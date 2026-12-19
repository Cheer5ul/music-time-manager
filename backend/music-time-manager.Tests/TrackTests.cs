using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class TrackTests(ApiFactory factory)
{
    private record Created(Guid Id);
    private record Ticket(Guid VersionId, string UploadUrl, string ContentType);
    private record Version(Guid Id, int Number, string FileName, long SizeBytes, double DurationSeconds, string UploadedByName);
    private record Track(Guid Id, string Title, int Position, List<Version> Versions, int OpenComments);
    private record Playback(string Url, string DownloadUrl, double DurationSeconds, float[] Peaks);
    private record Comment(Guid Id, Guid VersionId, int VersionNumber, Guid? ParentId, string Kind, double StartSeconds,
        double? EndSeconds, string Text, string AuthorName, bool Resolved, DateTime? EditedAt);
    private record Invite(string Code);

    // A plain HTTP client for the signed URLs: they point at storage, not at the API.
    private static readonly HttpClient Storage = new();
    private static readonly float[] Peaks = [0.1f, 0.8f, -0.5f, 0.3f];

    private sealed record Ctx(HttpClient Client, Guid GroupId, Guid ReleaseId, Guid TrackId)
    {
        public string Tracks => $"/groups/{GroupId}/releases/{ReleaseId}/tracks";
        public string Track => $"{Tracks}/{TrackId}";
    }

    private async Task<Ctx> CreateTrack(HttpClient? client = null)
    {
        client ??= await factory.CreateApprovedClient();
        var groupId = await client.CreateGroup();
        var release = await client.PostAsJsonAsync($"/groups/{groupId}/releases",
            new { title = "Night drive", releaseDate = DateTime.UtcNow.AddDays(30) });
        var releaseId = (await release.Content.ReadFromJsonAsync<Created>())!.Id;
        var track = await client.PostAsJsonAsync($"/groups/{groupId}/releases/{releaseId}/tracks", new { title = "Intro" });
        Assert.Equal(HttpStatusCode.OK, track.StatusCode);
        return new Ctx(client, groupId, releaseId, (await track.Content.ReadFromJsonAsync<Created>())!.Id);
    }

    /// <summary>The smallest bytes that start like a WAV file, plus a tag to tell files apart.</summary>
    private static byte[] Wav(string tag = "") => [.. "RIFF0000WAVE"u8, .. System.Text.Encoding.ASCII.GetBytes(tag)];

    private static string Md5(byte[] bytes) => Convert.ToBase64String(System.Security.Cryptography.MD5.HashData(bytes));

    /// <summary>The browser's PUT: the bytes with the type and the MD5 header the URL was signed for.</summary>
    private static async Task<HttpResponseMessage> Put(Ticket ticket, byte[] bytes, string? md5Header = null)
    {
        var put = new ByteArrayContent(bytes);
        put.Headers.ContentType = new MediaTypeHeaderValue(ticket.ContentType);
        put.Headers.ContentMD5 = Convert.FromBase64String(md5Header ?? Md5(bytes));
        return await Storage.PutAsync(ticket.UploadUrl, put);
    }

    /// <summary>The browser's upload: ask for a URL, PUT the bytes straight to storage, report it done.</summary>
    private static async Task<Guid> Upload(Ctx ctx, byte[] bytes, string fileName = "mix.wav", double duration = 90)
    {
        var ticket = await RequestUpload(ctx, fileName, bytes);
        Assert.Equal(HttpStatusCode.OK, (await Put(ticket, bytes)).StatusCode);

        var complete = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/{ticket.VersionId}/complete",
            new { durationSeconds = duration, peaks = Peaks });
        Assert.Equal(HttpStatusCode.OK, complete.StatusCode);
        return ticket.VersionId;
    }

    private static async Task<Ticket> RequestUpload(Ctx ctx, string fileName, byte[] bytes, string type = "audio/wav")
    {
        var response = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/upload-url",
            new { fileName, contentType = type, sizeBytes = bytes.Length, contentMd5 = Md5(bytes) });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<Ticket>())!;
    }

    private static async Task<Track> GetTrack(Ctx ctx) =>
        Assert.Single((await ctx.Client.GetFromJsonAsync<List<Track>>(ctx.Tracks))!);

    /// <summary>Any stored version or delete marker counts: a hidden file still takes space.</summary>
    private async Task<bool> InStorage(Ctx ctx, Guid versionId, string fileName = "mix.wav") =>
        await factory.StoredVersionCount(StorageKeys.Version(ctx.GroupId, ctx.ReleaseId, ctx.TrackId, versionId, fileName)) > 0;

    [Fact]
    public async Task Uploaded_versions_are_numbered_and_play_back_from_storage()
    {
        var ctx = await CreateTrack();
        var first = Wav("first-mix");
        await Upload(ctx, first);
        var second = await Upload(ctx, Wav("second-mix"), "mix v2.wav", duration: 95);

        var track = await GetTrack(ctx);
        Assert.Equal([2, 1], track.Versions.Select(v => v.Number));
        Assert.Equal(("mix v2.wav", 95d), (track.Versions[0].FileName, track.Versions[0].DurationSeconds));
        Assert.Equal(first.Length, track.Versions[1].SizeBytes);
        Assert.False(string.IsNullOrEmpty(track.Versions[0].UploadedByName));

        var playback = await ctx.Client.GetFromJsonAsync<Playback>($"{ctx.Track}/versions/{second}/playback");
        Assert.Equal(Peaks, playback!.Peaks);
        Assert.Equal(Wav("second-mix"), await Storage.GetByteArrayAsync(playback.Url));
        var download = await Storage.GetAsync(playback.DownloadUrl);
        Assert.Contains("attachment", download.Content.Headers.ContentDisposition?.ToString());
    }

    [Fact]
    public async Task Complete_without_the_file_drops_the_pending_version()
    {
        var ctx = await CreateTrack();
        var ticket = await RequestUpload(ctx, "mix.wav", Wav());

        var complete = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/{ticket.VersionId}/complete",
            new { durationSeconds = 90, peaks = Peaks });
        Assert.Equal(HttpStatusCode.BadRequest, complete.StatusCode);
        Assert.Empty((await GetTrack(ctx)).Versions);

        var again = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/{ticket.VersionId}/complete",
            new { durationSeconds = 90, peaks = Peaks });
        Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
    }

    [Fact]
    public async Task Upload_url_accepts_only_the_declared_bytes_even_after_completion()
    {
        var ctx = await CreateTrack();
        var mix = Wav("mix");
        var ticket = await RequestUpload(ctx, "mix.wav", mix);

        // Another file through the same URL: a bigger one, or one of the same size, with either MD5 header.
        var bigger = Wav(new string('x', 64 * 1024));
        var sameSize = Wav("zip");
        Assert.False((await Put(ticket, bigger)).IsSuccessStatusCode);
        Assert.False((await Put(ticket, sameSize)).IsSuccessStatusCode);
        Assert.False((await Put(ticket, sameSize, Md5(mix))).IsSuccessStatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Put(ticket, mix)).StatusCode);
        var complete = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/{ticket.VersionId}/complete",
            new { durationSeconds = 90, peaks = Peaks });
        Assert.Equal(HttpStatusCode.OK, complete.StatusCode);

        // The URL is still alive after completion, and still refuses any swap.
        Assert.False((await Put(ticket, bigger)).IsSuccessStatusCode);
        Assert.False((await Put(ticket, sameSize, Md5(mix))).IsSuccessStatusCode);
        Assert.Equal(mix.Length, (await GetTrack(ctx)).Versions.Single().SizeBytes);
    }

    [Fact]
    public async Task A_file_that_is_not_audio_inside_is_removed_on_complete()
    {
        var ctx = await CreateTrack();
        var zip = "PK\u0003\u0004 not a song, an archive renamed to .mp3"u8.ToArray();
        var ticket = await RequestUpload(ctx, "song.mp3", zip, "audio/mpeg");
        Assert.Equal(HttpStatusCode.OK, (await Put(ticket, zip)).StatusCode);

        var complete = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/{ticket.VersionId}/complete",
            new { durationSeconds = 90, peaks = Peaks });
        Assert.Equal(HttpStatusCode.BadRequest, complete.StatusCode);
        Assert.Empty((await GetTrack(ctx)).Versions);
        Assert.False(await InStorage(ctx, ticket.VersionId, "song.mp3"));
    }

    [Fact]
    public async Task Pending_upload_is_not_listed_and_cannot_be_played()
    {
        var ctx = await CreateTrack();
        var ticket = await RequestUpload(ctx, "mix.wav", Wav());

        Assert.Empty((await GetTrack(ctx)).Versions);
        var play = await ctx.Client.GetAsync($"{ctx.Track}/versions/{ticket.VersionId}/playback");
        Assert.Equal(HttpStatusCode.NotFound, play.StatusCode);
    }

    [Theory]
    [InlineData("notes.txt", "text/plain", 1000)]
    [InlineData("mix.wav", "text/plain", 1000)]
    [InlineData("mix.exe", "audio/wav", 1000)]
    [InlineData("mix.wav", "audio/wav", 151L * 1024 * 1024)]
    [InlineData("mix.wav", "audio/wav", 0)]
    public async Task Non_audio_or_oversized_files_are_refused(string fileName, string type, long size)
    {
        var ctx = await CreateTrack();
        var response = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/upload-url",
            new { fileName, contentType = type, sizeBytes = size, contentMd5 = Md5(Wav()) });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("not-base64")]
    [InlineData("AAAA")]
    public async Task Upload_needs_the_file_md5(string? contentMd5)
    {
        var ctx = await CreateTrack();
        var response = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/versions/upload-url",
            new { fileName = "mix.wav", contentType = "audio/wav", sizeBytes = 100, contentMd5 });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Comments_mark_regions_take_replies_and_can_be_resolved()
    {
        var ctx = await CreateTrack();
        var v1 = await Upload(ctx, Wav("v1"));

        var add = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments",
            new { versionId = v1, startSeconds = 30.0, endSeconds = 42.5, text = " The low end is too loud " });
        Assert.Equal(HttpStatusCode.OK, add.StatusCode);
        var root = (await add.Content.ReadFromJsonAsync<Created>())!.Id;
        // A reply sits on the thread's moment whatever time it sends.
        var reply = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments",
            new { versionId = v1, parentId = root, startSeconds = 0.0, text = "Cut 2 dB at 80 Hz" });
        Assert.Equal(HttpStatusCode.OK, reply.StatusCode);
        Assert.Equal(1, (await GetTrack(ctx)).OpenComments);

        var v2 = await Upload(ctx, Wav("v2"));
        await ctx.Client.PatchAsJsonAsync($"{ctx.Track}/comments/{root}", new { resolved = true });

        // Comments of every version come back, each with its version number.
        var comments = (await ctx.Client.GetFromJsonAsync<List<Comment>>($"{ctx.Track}/comments"))!;
        Assert.Equal(2, comments.Count);
        var thread = comments.Single(c => c.Id == root);
        Assert.Equal(("The low end is too loud", 1, true), (thread.Text, thread.VersionNumber, thread.Resolved));
        var answer = comments.Single(c => c.ParentId == root);
        Assert.Equal((30.0, (double?)42.5, v1), (answer.StartSeconds, answer.EndSeconds, answer.VersionId));
        Assert.Equal(0, (await GetTrack(ctx)).OpenComments);

        var onV2 = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments",
            new { versionId = v2, startSeconds = 10.0, text = "Better now" });
        Assert.Equal(HttpStatusCode.OK, onV2.StatusCode);

        // Deleting the thread takes its replies.
        Assert.Equal(HttpStatusCode.OK, (await ctx.Client.DeleteAsync($"{ctx.Track}/comments/{root}")).StatusCode);
        Assert.Equal(["Better now"], (await ctx.Client.GetFromJsonAsync<List<Comment>>($"{ctx.Track}/comments"))!.Select(c => c.Text));
    }

    [Fact]
    public async Task Praise_is_kept_apart_from_notes_to_fix()
    {
        var ctx = await CreateTrack();
        var v1 = await Upload(ctx, Wav(""));
        var praise = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments",
            new { versionId = v1, startSeconds = 20.0, endSeconds = 28.0, text = "Great drop", kind = "Praise" });
        var id = (await praise.Content.ReadFromJsonAsync<Created>())!.Id;
        await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments", new { versionId = v1, parentId = id, startSeconds = 0.0, text = "Agree" });
        await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments", new { versionId = v1, startSeconds = 5.0, text = "Too loud" });

        var comments = (await ctx.Client.GetFromJsonAsync<List<Comment>>($"{ctx.Track}/comments"))!;
        // Replies follow their thread's kind; a note without a kind is a note.
        Assert.Equal(["Note", "Praise", "Praise"], comments.OrderBy(c => c.Kind).Select(c => c.Kind));
        Assert.Equal("Note", comments.Single(c => c.Text == "Too loud").Kind);
        // Only notes to fix count as open.
        Assert.Equal(1, (await GetTrack(ctx)).OpenComments);
        var bad = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments", new { versionId = v1, startSeconds = 1.0, text = "?", kind = "Rant" });
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }

    [Fact]
    public async Task Invalid_comments_are_refused()
    {
        var ctx = await CreateTrack();
        var v1 = await Upload(ctx, Wav(""), duration: 60);
        object[] bad =
        [
            new { versionId = v1, startSeconds = 10.0, text = " " },
            new { versionId = v1, startSeconds = 10.0, endSeconds = 5.0, text = "Backwards" },
            new { versionId = v1, startSeconds = 500.0, text = "After the end" },
            new { versionId = v1, startSeconds = 1.0, text = new string('a', 1001) },
        ];
        foreach (var body in bad)
            Assert.Equal(HttpStatusCode.BadRequest, (await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments", body)).StatusCode);
    }

    [Fact]
    public async Task Members_resolve_any_comment_but_edit_only_their_own()
    {
        var ctx = await CreateTrack();
        var v1 = await Upload(ctx, Wav(""));
        var add = await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments", new { versionId = v1, startSeconds = 5.0, text = "Vocal too quiet" });
        var id = (await add.Content.ReadFromJsonAsync<Created>())!.Id;

        var invite = await (await ctx.Client.PostAsJsonAsync($"/groups/{ctx.GroupId}/invites", new { })).Content.ReadFromJsonAsync<Invite>();
        var mate = await factory.CreateApprovedClient();
        Assert.Equal(HttpStatusCode.OK, (await mate.PostAsJsonAsync("/groups/join", new { code = invite!.Code })).StatusCode);
        var url = $"{ctx.Track}/comments/{id}";

        Assert.Equal(HttpStatusCode.OK, (await mate.PatchAsJsonAsync(url, new { resolved = true })).StatusCode);
        // Marking fixed is not an edit.
        Assert.Null((await ctx.Client.GetFromJsonAsync<List<Comment>>($"{ctx.Track}/comments"))!.Single().EditedAt);
        Assert.Equal(HttpStatusCode.Forbidden, (await mate.PatchAsJsonAsync(url, new { text = "Mine now" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await mate.DeleteAsync(url)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ctx.Client.PatchAsJsonAsync(url, new { text = "Vocal +1 dB" })).StatusCode);
        var edited = (await ctx.Client.GetFromJsonAsync<List<Comment>>($"{ctx.Track}/comments"))!.Single();
        Assert.Equal("Vocal +1 dB", edited.Text);
        Assert.NotNull(edited.EditedAt);
    }

    private record Activity(Guid Id, string Kind, string Title, string? Text, string ActorName);
    private record Inbox(List<Activity> Activity, int Unread);

    [Fact]
    public async Task Members_hear_about_new_releases_and_tracks_and_authors_about_marks()
    {
        // Made before the mate joins: not news to them.
        var ctx = await CreateTrack();
        var v1 = await Upload(ctx, Wav(""));
        var invite = await (await ctx.Client.PostAsJsonAsync($"/groups/{ctx.GroupId}/invites", new { })).Content.ReadFromJsonAsync<Invite>();
        var mate = await factory.CreateApprovedClient();
        Assert.Equal(HttpStatusCode.OK, (await mate.PostAsJsonAsync("/groups/join", new { code = invite!.Code })).StatusCode);

        var release = await mate.PostAsJsonAsync($"/groups/{ctx.GroupId}/releases",
            new { title = "B-sides", releaseDate = DateTime.UtcNow.AddDays(40) });
        var mateCtx = ctx with { Client = mate, ReleaseId = (await release.Content.ReadFromJsonAsync<Created>())!.Id };
        var track = await mate.PostAsJsonAsync(mateCtx.Tracks, new { title = "Outro" });
        mateCtx = mateCtx with { TrackId = (await track.Content.ReadFromJsonAsync<Created>())!.Id };
        var v2 = await Upload(mateCtx, Wav("b"));

        await mate.PostAsJsonAsync($"{ctx.Track}/comments", new { versionId = v1, startSeconds = 20.0, endSeconds = 28.0, text = "Great drop", kind = "Praise" });
        // The author's own mark on their track is not news to them.
        await ctx.Client.PostAsJsonAsync($"{ctx.Track}/comments", new { versionId = v1, startSeconds = 5.0, text = "Fix intro" });
        await ctx.Client.PostAsJsonAsync($"{mateCtx.Track}/comments", new { versionId = v2, startSeconds = 5.0, text = "Too loud" });

        var owner = (await ctx.Client.GetFromJsonAsync<Inbox>("/me/notifications"))!;
        Assert.Equal(["Praise", "Track", "Release"], owner.Activity.Select(a => a.Kind));
        Assert.Equal(("Intro", "Great drop", 3), (owner.Activity[0].Title, owner.Activity[0].Text, owner.Unread));
        await ctx.Client.PostAsync("/me/notifications/seen", null);
        Assert.Equal(0, (await ctx.Client.GetFromJsonAsync<Inbox>("/me/notifications"))!.Unread);

        var mates = (await mate.GetFromJsonAsync<Inbox>("/me/notifications"))!;
        Assert.Equal(("Note", "Outro", "Too loud"), (Assert.Single(mates.Activity).Kind, mates.Activity[0].Title, mates.Activity[0].Text));

        // Deleting the track takes its marks out of the notifications.
        Assert.Equal(HttpStatusCode.OK, (await mate.DeleteAsync(mateCtx.Track)).StatusCode);
        Assert.Empty((await mate.GetFromJsonAsync<Inbox>("/me/notifications"))!.Activity);
    }

    [Fact]
    public async Task Deleting_a_track_or_its_release_removes_the_files()
    {
        var ctx = await CreateTrack();
        var version = await Upload(ctx, Wav(""));
        Assert.True(await InStorage(ctx, version));
        Assert.Equal(HttpStatusCode.OK, (await ctx.Client.DeleteAsync(ctx.Track)).StatusCode);
        Assert.False(await InStorage(ctx, version));

        var other = await CreateTrack();
        var kept = await Upload(other, Wav(""));
        Assert.Equal(HttpStatusCode.OK, (await other.Client.DeleteAsync($"/groups/{other.GroupId}/releases/{other.ReleaseId}")).StatusCode);
        Assert.False(await InStorage(other, kept));
        Assert.Equal(HttpStatusCode.NotFound, (await other.Client.GetAsync(other.Tracks)).StatusCode);
    }

    [Fact]
    public async Task Other_projects_cannot_reach_tracks_files_or_comments()
    {
        var ctx = await CreateTrack();
        var version = await Upload(ctx, Wav(""));
        var stranger = await factory.CreateApprovedClient();

        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync(ctx.Tracks)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"{ctx.Track}/versions/{version}/playback")).StatusCode);

        // A track is only reachable through its own release and project.
        var own = await CreateTrack(stranger);
        var viaOwn = $"/groups/{own.GroupId}/releases/{own.ReleaseId}/tracks/{ctx.TrackId}";
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"{viaOwn}/versions/{version}/playback")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync(viaOwn)).StatusCode);
        var comment = await stranger.PostAsJsonAsync($"{own.Tracks}/{own.TrackId}/comments", new { versionId = version, startSeconds = 1.0, text = "Hi" });
        Assert.Equal(HttpStatusCode.NotFound, comment.StatusCode);
        Assert.Single((await GetTrack(ctx)).Versions);
    }

    [Fact]
    public async Task Tracks_can_be_renamed_and_titles_are_checked()
    {
        var ctx = await CreateTrack();
        Assert.Equal(HttpStatusCode.OK, (await ctx.Client.PatchAsJsonAsync(ctx.Track, new { title = " Outro " })).StatusCode);
        Assert.Equal("Outro", (await GetTrack(ctx)).Title);
        Assert.Equal(HttpStatusCode.BadRequest, (await ctx.Client.PatchAsJsonAsync(ctx.Track, new { title = "" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await ctx.Client.PostAsJsonAsync(ctx.Tracks, new { title = new string('x', 101) })).StatusCode);
    }
}
