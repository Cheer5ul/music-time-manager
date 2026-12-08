using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class BeatTests(ApiFactory factory)
{
    private record Created(Guid Id);
    private record Ticket(Guid BeatId, string UploadUrl, string ContentType);
    private record BeatRow(Guid Id, string Title, int? Bpm, string? Key, string? Comment, bool Rework, string FileName, long SizeBytes,
        double DurationSeconds, Guid UploadedBy, string UploadedByName, Guid? TakenBy, string? TakenByName, int Comments);
    private record Message(Guid Id, Guid AuthorId, string AuthorName, string Text);
    private record Playback(string Url, string DownloadUrl, double DurationSeconds, float[] Peaks);
    private record Media(string Kind, string Url, double DurationSeconds, float[]? Peaks, string? FileName);
    private record Post(Guid Id, string Text, List<Media> Media);
    private record Invite(string Code);

    private static readonly HttpClient Storage = new();
    private static readonly float[] Peaks = [0.1f, 0.8f, 0.5f, 0.3f];

    /// <summary>The smallest bytes that start like an MP3 (an ID3 tag), plus a tag to tell files apart.</summary>
    private static byte[] Mp3(string tag = "") => [.. "ID3\u0004\0\0\0\0\0\0"u8, .. System.Text.Encoding.ASCII.GetBytes(tag)];

    private static string Md5(byte[] bytes) => Convert.ToBase64String(System.Security.Cryptography.MD5.HashData(bytes));

    private static async Task<HttpResponseMessage> RequestUpload(HttpClient client, Guid groupId, byte[] bytes,
        string title = "Night bounce", int? bpm = 140, string? key = "Am", string type = "audio/mpeg",
        string fileName = "bounce.mp3", string? comment = null) =>
        await client.PostAsJsonAsync($"/groups/{groupId}/beats", new
        {
            title, bpm, key, fileName, contentType = type, sizeBytes = bytes.Length, contentMd5 = Md5(bytes), comment,
        });

    /// <summary>The browser's upload: ask for a URL, PUT the bytes straight to storage, report it done.</summary>
    private static async Task<Guid> Upload(HttpClient client, Guid groupId, byte[]? bytes = null, string title = "Night bounce")
    {
        bytes ??= Mp3(title);
        var response = await RequestUpload(client, groupId, bytes, title);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var ticket = (await response.Content.ReadFromJsonAsync<Ticket>())!;

        var put = new ByteArrayContent(bytes);
        put.Headers.ContentType = new MediaTypeHeaderValue(ticket.ContentType);
        put.Headers.ContentMD5 = Convert.FromBase64String(Md5(bytes));
        Assert.Equal(HttpStatusCode.OK, (await Storage.PutAsync(ticket.UploadUrl, put)).StatusCode);

        var complete = await client.PostAsJsonAsync($"/groups/{groupId}/beats/{ticket.BeatId}/complete",
            new { durationSeconds = 120, peaks = Peaks });
        Assert.Equal(HttpStatusCode.OK, complete.StatusCode);
        return ticket.BeatId;
    }

    private static async Task<List<BeatRow>> GetBeats(HttpClient client, Guid groupId) =>
        (await client.GetFromJsonAsync<List<BeatRow>>($"/groups/{groupId}/beats"))!;

    private async Task<HttpClient> JoinedMate(HttpClient owner, Guid groupId)
    {
        var invite = await (await owner.PostAsJsonAsync($"/groups/{groupId}/invites", new { })).Content.ReadFromJsonAsync<Invite>();
        var mate = await factory.CreateApprovedClient();
        Assert.Equal(HttpStatusCode.OK, (await mate.PostAsJsonAsync("/groups/join", new { code = invite!.Code })).StatusCode);
        return mate;
    }

    [Fact]
    public async Task Uploaded_beats_are_listed_with_details_and_play_from_storage()
    {
        var client = await factory.CreateApprovedClient();
        var groupId = await client.CreateGroup();
        var pending = await RequestUpload(client, groupId, Mp3("never sent"), "Pending");
        Assert.Equal(HttpStatusCode.OK, pending.StatusCode);
        var id = await Upload(client, groupId);

        var beat = Assert.Single(await GetBeats(client, groupId));
        Assert.Equal((id, "Night bounce", 140, "Am", "bounce.mp3", 120d), (beat.Id, beat.Title, beat.Bpm, beat.Key, beat.FileName, beat.DurationSeconds));
        Assert.Null(beat.TakenBy);
        Assert.Equal(((string?)null, false), (beat.Comment, beat.Rework));

        var playback = await client.GetFromJsonAsync<Playback>($"/groups/{groupId}/beats/{id}/playback");
        Assert.Equal(Peaks, playback!.Peaks);
        Assert.Equal(Mp3("Night bounce"), await Storage.GetByteArrayAsync(playback.Url));

        var edit = await client.PatchAsJsonAsync($"/groups/{groupId}/beats/{id}", new { title = "Bounce", bpm = (int?)null, key = "F#m", comment = "  Hook on 0:40  ", rework = true });
        Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        beat = Assert.Single(await GetBeats(client, groupId));
        Assert.Equal(("Bounce", (int?)null, "F#m", "Hook on 0:40", true), (beat.Title, beat.Bpm, beat.Key, beat.Comment, beat.Rework));

        // No key and a blank comment are both "none".
        edit = await client.PatchAsJsonAsync($"/groups/{groupId}/beats/{id}", new { title = "Bounce", key = (string?)null, comment = " " });
        Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        beat = Assert.Single(await GetBeats(client, groupId));
        Assert.Equal(((string?)null, (string?)null, false), (beat.Key, beat.Comment, beat.Rework));
    }

    [Theory]
    [InlineData("", 140, "Am", "audio/mpeg")]
    [InlineData("Beat", 20, "Am", "audio/mpeg")]
    [InlineData("Beat", 140, "Hm", "audio/mpeg")]
    [InlineData("Beat", 140, "Am", "audio/wav")]
    public async Task Invalid_details_or_files_are_refused(string title, int bpm, string key, string type)
    {
        var client = await factory.CreateApprovedClient();
        var groupId = await client.CreateGroup();
        var response = await RequestUpload(client, groupId, Mp3(), title, bpm, key, type);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task A_too_long_comment_is_refused()
    {
        var client = await factory.CreateApprovedClient();
        var groupId = await client.CreateGroup();
        var response = await RequestUpload(client, groupId, Mp3(), comment: new string('a', BeatRules.MAX_COMMENT_LENGTH + 1));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Only_one_member_takes_a_beat_and_only_the_taker_or_author_frees_it()
    {
        var owner = await factory.CreateApprovedClient();
        var groupId = await owner.CreateGroup();
        var id = await Upload(owner, groupId);
        var mate = await JoinedMate(owner, groupId);
        var third = await JoinedMate(owner, groupId);
        var take = $"/groups/{groupId}/beats/{id}/take";

        Assert.Equal(HttpStatusCode.OK, (await mate.PutAsync(take, null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await mate.PutAsync(take, null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await third.PutAsync(take, null)).StatusCode);
        var beat = Assert.Single(await GetBeats(owner, groupId));
        Assert.Equal((await mate.GetMe()).Id, beat.TakenBy);
        Assert.False(string.IsNullOrEmpty(beat.TakenByName));

        Assert.Equal(HttpStatusCode.Forbidden, (await third.DeleteAsync(take)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.DeleteAsync(take)).StatusCode);
        Assert.Null(Assert.Single(await GetBeats(owner, groupId)).TakenBy);
        Assert.Equal(HttpStatusCode.OK, (await third.PutAsync(take, null)).StatusCode);
    }

    [Fact]
    public async Task Sharing_posts_a_copy_to_the_feed_that_outlives_the_beat()
    {
        var client = await factory.CreateApprovedClient();
        var groupId = await client.CreateGroup();
        var id = await Upload(client, groupId);

        var share = await client.PostAsJsonAsync($"/groups/{groupId}/beats/{id}/share", new { text = "Free beat, 140 BPM" });
        Assert.Equal(HttpStatusCode.OK, share.StatusCode);
        var postId = (await share.Content.ReadFromJsonAsync<Created>())!.Id;

        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync($"/groups/{groupId}/beats/{id}")).StatusCode);
        Assert.Empty(await GetBeats(client, groupId));
        Assert.Equal(0, await factory.StoredVersionCount(StorageKeys.Beat(groupId, id, "bounce.mp3")));

        // Any other site user reads the post, and its file is still there.
        var reader = await factory.CreateApprovedClient();
        var post = (await reader.GetFromJsonAsync<Post>($"/feed/posts/{postId}"))!;
        Assert.Equal("Free beat, 140 BPM", post.Text);
        var audio = Assert.Single(post.Media);
        Assert.Equal(("Audio", "bounce.mp3", 120d), (audio.Kind, audio.FileName, audio.DurationSeconds));
        Assert.Equal(Peaks, audio.Peaks);
        Assert.Equal(Mp3("Night bounce"), await Storage.GetByteArrayAsync(audio.Url));
    }

    [Fact]
    public async Task Beats_of_another_project_are_out_of_reach()
    {
        var owner = await factory.CreateApprovedClient();
        var groupId = await owner.CreateGroup();
        var id = await Upload(owner, groupId);
        var stranger = await factory.CreateApprovedClient();
        var strangerGroup = await stranger.CreateGroup();

        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/groups/{groupId}/beats")).StatusCode);
        // Their own project's URL with this beat's id finds nothing.
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsync($"/groups/{strangerGroup}/beats/{id}/take", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsJsonAsync($"/groups/{strangerGroup}/beats/{id}/share", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync($"/groups/{strangerGroup}/beats/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PostAsJsonAsync($"/groups/{strangerGroup}/beats/{id}/comments", new { text = "hi" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/groups/{strangerGroup}/beats/{id}/comments")).StatusCode);
        Assert.Single(await GetBeats(owner, groupId));
    }

    [Fact]
    public async Task Members_discuss_a_beat_and_only_the_author_or_uploader_deletes_a_comment()
    {
        var owner = await factory.CreateApprovedClient();
        var groupId = await owner.CreateGroup();
        var id = await Upload(owner, groupId);
        var mate = await JoinedMate(owner, groupId);
        var other = await JoinedMate(owner, groupId);
        var url = $"/groups/{groupId}/beats/{id}/comments";

        Assert.Equal(HttpStatusCode.BadRequest, (await mate.PostAsJsonAsync(url, new { text = "  " })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await mate.PostAsJsonAsync(url, new { text = new string('a', BeatRules.MAX_DISCUSSION_LENGTH + 1) })).StatusCode);
        var first = (await (await mate.PostAsJsonAsync(url, new { text = " Hard beat! " })).Content.ReadFromJsonAsync<Created>())!.Id;
        var second = (await (await other.PostAsJsonAsync(url, new { text = "Taking notes" })).Content.ReadFromJsonAsync<Created>())!.Id;

        var thread = (await owner.GetFromJsonAsync<List<Message>>(url))!;
        Assert.Equal(["Hard beat!", "Taking notes"], thread.Select(m => m.Text));
        Assert.Equal(2, Assert.Single(await GetBeats(owner, groupId)).Comments);

        // Neither the author nor the beat's uploader: refused.
        Assert.Equal(HttpStatusCode.Forbidden, (await other.DeleteAsync($"{url}/{first}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await mate.DeleteAsync($"{url}/{first}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.DeleteAsync($"{url}/{second}")).StatusCode);
        Assert.Empty((await owner.GetFromJsonAsync<List<Message>>(url))!);

        await mate.PostAsJsonAsync(url, new { text = "Gone with the beat" });
        Assert.Equal(HttpStatusCode.OK, (await owner.DeleteAsync($"/groups/{groupId}/beats/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync(url)).StatusCode);
    }

    [Fact]
    public void Feed_peaks_keep_the_loudest_of_each_slice()
    {
        var peaks = Enumerable.Range(0, 900).Select(i => i == 450 ? -0.9f : 0.1f).ToArray();
        var feed = BeatRules.FeedPeaks(peaks);
        Assert.Equal(FeedRules.MAX_PEAKS, feed.Length);
        Assert.Equal(0.9f, feed.Max());
        Assert.All(feed, p => Assert.InRange(p, 0, 1));
    }
}
