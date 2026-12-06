using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class FeedTests(ApiFactory factory)
{
    private record Created(Guid Id);
    private record Ticket(Guid MediaId, string UploadUrl, string ContentType);
    private record CreatedPost(Guid Id, List<Ticket> Uploads);
    private record Media(Guid Id, string Kind, string Url, int Width, int Height, double DurationSeconds,
        float[]? Peaks, string? FileName);
    private record Post(Guid Id, Guid AuthorId, string AuthorName, string Text, List<Media> Media, int Likes,
        bool LikedByMe, int Comments);
    private record Page(List<Post> Posts, DateTime? NextBefore);
    private record Comment(Guid Id, Guid AuthorId, string AuthorName, string Text);

    private static readonly HttpClient Storage = new();

    /// <summary>The smallest bytes that start like a WebP file, plus a tag to tell files apart.</summary>
    private static byte[] Webp(string tag = "") => [.. "RIFF0000WEBP"u8, .. System.Text.Encoding.ASCII.GetBytes(tag)];

    private static string Md5(byte[] bytes) => Convert.ToBase64String(System.Security.Cryptography.MD5.HashData(bytes));

    /// <summary>Starts like an MP4 (ISO box "ftyp") and like an MP3 (ID3 tag).</summary>
    private static byte[] Mp4(string tag = "") => [0, 0, 0, 0x18, .. "ftypmp42"u8, .. System.Text.Encoding.ASCII.GetBytes(tag)];
    private static byte[] Mp3(string tag = "") => [.. "ID3"u8, 4, 0, 0, .. System.Text.Encoding.ASCII.GetBytes(tag)];

    private static readonly float[] Peaks = [0.1f, 0.9f, 0.4f];

    private static object PhotoOf(byte[] bytes, string type = "image/webp") =>
        new { kind = "Image", contentType = type, sizeBytes = bytes.Length, contentMd5 = Md5(bytes), width = 1600, height = 900 };

    private static object VideoOf(byte[] bytes, double duration = 30) =>
        new { kind = "Video", contentType = "video/mp4", sizeBytes = bytes.Length, contentMd5 = Md5(bytes), width = 1920,
            height = 1080, durationSeconds = duration };

    private static object AudioOf(byte[] bytes, float[]? peaks = null) =>
        new { kind = "Audio", contentType = "audio/mpeg", sizeBytes = bytes.Length, contentMd5 = Md5(bytes),
            durationSeconds = 185.5, peaks = peaks ?? Peaks, fileName = "Night shift (demo).mp3" };

    private static async Task<CreatedPost> Create(HttpClient client, string? text, params object[] media)
    {
        var response = await client.PostAsJsonAsync("/feed/posts", new { text, media });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CreatedPost>())!;
    }

    private static async Task Put(Ticket ticket, byte[] bytes)
    {
        var put = new ByteArrayContent(bytes);
        put.Headers.ContentType = new MediaTypeHeaderValue(ticket.ContentType);
        put.Headers.ContentMD5 = Convert.FromBase64String(Md5(bytes));
        Assert.Equal(HttpStatusCode.OK, (await Storage.PutAsync(ticket.UploadUrl, put)).StatusCode);
    }

    private static async Task<Post?> Find(HttpClient client, Guid postId)
    {
        var response = await client.GetAsync($"/feed/posts/{postId}");
        return response.IsSuccessStatusCode ? await response.Content.ReadFromJsonAsync<Post>() : null;
    }

    [Fact]
    public async Task Text_post_is_seen_by_everyone_with_likes_and_comments()
    {
        var author = await factory.CreateApprovedClient();
        var reader = await factory.CreateApprovedClient();
        var post = await Create(author, "  New mix is out  ");
        Assert.Empty(post.Uploads);

        var page = await reader.GetFromJsonAsync<Page>("/feed");
        var seen = Assert.Single(page!.Posts, p => p.Id == post.Id);
        Assert.Equal("New mix is out", seen.Text);
        Assert.Equal((await author.GetMe()).Id, seen.AuthorId);

        // A double click likes once.
        Assert.Equal(HttpStatusCode.OK, (await reader.PutAsync($"/feed/posts/{post.Id}/like", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await reader.PutAsync($"/feed/posts/{post.Id}/like", null)).StatusCode);
        Assert.Equal((1, true), (await Find(reader, post.Id)) is { } liked ? (liked.Likes, liked.LikedByMe) : default);
        Assert.False((await Find(author, post.Id))!.LikedByMe);

        var comment = await reader.PostAsJsonAsync($"/feed/posts/{post.Id}/comments", new { text = "Fire" });
        Assert.Equal(HttpStatusCode.OK, comment.StatusCode);
        var comments = await author.GetFromJsonAsync<List<Comment>>($"/feed/posts/{post.Id}/comments");
        Assert.Equal("Fire", Assert.Single(comments!).Text);
        Assert.Equal(1, (await Find(author, post.Id))!.Comments);

        Assert.Equal(HttpStatusCode.OK, (await reader.DeleteAsync($"/feed/posts/{post.Id}/like")).StatusCode);
        Assert.Equal(0, (await Find(reader, post.Id))!.Likes);
    }

    [Fact]
    public async Task Photo_post_appears_only_after_its_photos_are_checked()
    {
        var author = await factory.CreateApprovedClient();
        var reader = await factory.CreateApprovedClient();
        var first = Webp("cover");
        var second = Webp("studio");
        var post = await Create(author, null, PhotoOf(first), PhotoOf(second));
        Assert.Equal(2, post.Uploads.Count);

        Assert.Null(await Find(reader, post.Id));
        await Put(post.Uploads[0], first);
        await Put(post.Uploads[1], second);
        Assert.Equal(HttpStatusCode.OK, (await author.PostAsync($"/feed/posts/{post.Id}/publish", null)).StatusCode);

        var seen = await Find(reader, post.Id);
        Assert.Equal(post.Uploads.Select(u => u.MediaId), seen!.Media.Select(p => p.Id));
        Assert.Equal((1600, 900), (seen.Media[0].Width, seen.Media[0].Height));
        Assert.Equal(second, await Storage.GetByteArrayAsync(seen.Media[1].Url));

        Assert.Equal(HttpStatusCode.OK, (await author.DeleteAsync($"/feed/posts/{post.Id}")).StatusCode);
        Assert.Null(await Find(reader, post.Id));
        Assert.Equal(0, await factory.StoredVersionCount(StorageKeys.Post(post.Id)));
    }

    [Fact]
    public async Task Video_and_music_play_back_with_their_details()
    {
        var author = await factory.CreateApprovedClient();
        var video = Mp4("clip");
        var song = Mp3("song");
        var post = await Create(author, "Clip and the demo", VideoOf(video), AudioOf(song));
        await Put(post.Uploads[0], video);
        await Put(post.Uploads[1], song);
        Assert.Equal(HttpStatusCode.OK, (await author.PostAsync($"/feed/posts/{post.Id}/publish", null)).StatusCode);

        var seen = (await Find(author, post.Id))!;
        Assert.Equal(["Video", "Audio"], seen.Media.Select(m => m.Kind));
        Assert.Equal((1920, 1080, 30d), (seen.Media[0].Width, seen.Media[0].Height, seen.Media[0].DurationSeconds));
        Assert.Equal(("Night shift (demo).mp3", 185.5), (seen.Media[1].FileName, seen.Media[1].DurationSeconds));
        Assert.Equal(Peaks, seen.Media[1].Peaks);
        Assert.Equal(song, await Storage.GetByteArrayAsync(seen.Media[1].Url));

        // Music bytes declared as video: the size and MD5 match, the content does not.
        var fake = await Create(author, null, VideoOf(song));
        await Put(fake.Uploads[0], song);
        Assert.Equal(HttpStatusCode.BadRequest, (await author.PostAsync($"/feed/posts/{fake.Id}/publish", null)).StatusCode);
    }

    [Fact]
    public async Task Publish_without_the_photo_or_with_another_file_drops_the_post()
    {
        var author = await factory.CreateApprovedClient();
        var missing = await Create(author, "Look", PhotoOf(Webp()));
        Assert.Equal(HttpStatusCode.BadRequest, (await author.PostAsync($"/feed/posts/{missing.Id}/publish", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await author.PostAsync($"/feed/posts/{missing.Id}/publish", null)).StatusCode);

        // A zip renamed .webp: the right size and MD5, but not an image.
        var zip = "PK\u0003\u0004 not an image"u8.ToArray();
        var fake = await Create(author, "Look", PhotoOf(zip));
        await Put(fake.Uploads[0], zip);
        Assert.Equal(HttpStatusCode.BadRequest, (await author.PostAsync($"/feed/posts/{fake.Id}/publish", null)).StatusCode);
        Assert.Equal(0, await factory.StoredVersionCount(StorageKeys.Post(fake.Id)));
    }

    [Fact]
    public async Task Only_the_author_or_a_site_admin_deletes_posts_and_comments()
    {
        var author = await factory.CreateApprovedClient();
        var other = await factory.CreateApprovedClient();
        var admin = await factory.GetAdminClient();
        var post = await Create(author, "Hello");
        var comment = await (await author.PostAsJsonAsync($"/feed/posts/{post.Id}/comments", new { text = "mine" }))
            .Content.ReadFromJsonAsync<Created>();

        Assert.Equal(HttpStatusCode.Forbidden, (await other.DeleteAsync($"/feed/posts/{post.Id}/comments/{comment!.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.DeleteAsync($"/feed/posts/{post.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.DeleteAsync($"/feed/posts/{post.Id}/comments/{comment.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.DeleteAsync($"/feed/posts/{post.Id}")).StatusCode);
        Assert.Null(await Find(author, post.Id));

        // Someone else's unfinished post does not exist for others.
        var draft = await Create(author, null, PhotoOf(Webp()));
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"/feed/posts/{draft.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsync($"/feed/posts/{draft.Id}/publish", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsync($"/feed/posts/{draft.Id}/like", null)).StatusCode);
    }

    [Fact]
    public async Task Invalid_posts_and_comments_are_refused()
    {
        var client = await factory.CreateApprovedClient();
        async Task<HttpStatusCode> Post(object body) => (await client.PostAsJsonAsync("/feed/posts", body)).StatusCode;

        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { text = "   " }));
        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { text = new string('a', 2001) }));
        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { text = "x", media = Enumerable.Repeat(PhotoOf(Webp()), 5) }));
        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { text = "x", media = new[] { PhotoOf(Webp(), "image/gif") } }));
        // A video over 10 minutes, music without its waveform, a video declared as music.
        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { media = new[] { VideoOf(Mp4(), duration: 601) } }));
        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { media = new[] { AudioOf(Mp3(), peaks: []) } }));
        Assert.Equal(HttpStatusCode.BadRequest, await Post(new { media = new[] { new { kind = "Audio", contentType = "video/mp4",
            sizeBytes = 10, contentMd5 = Md5(Mp4()), durationSeconds = 5, peaks = Peaks, fileName = "a.mp4" } } }));

        var post = await Create(client, "ok");
        var comment = await client.PostAsJsonAsync($"/feed/posts/{post.Id}/comments", new { text = " " });
        Assert.Equal(HttpStatusCode.BadRequest, comment.StatusCode);
    }

    [Fact]
    public async Task Unfinished_uploads_are_capped_per_author()
    {
        var client = await factory.CreateApprovedClient();
        for (var i = 0; i < 3; i++) await Create(client, null, PhotoOf(Webp($"{i}")));

        var refused = await client.PostAsJsonAsync("/feed/posts", new { media = new[] { PhotoOf(Webp("x")) } });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        // Text posts need no upload and still go through.
        await Create(client, "still here");
    }

    [Fact]
    public async Task Feed_pages_go_back_in_time_without_gaps_or_repeats()
    {
        var client = await factory.CreateApprovedClient();
        var mine = new List<Guid>();
        for (var i = 0; i < 21; i++) mine.Add((await Create(client, $"post {i}")).Id);

        var first = (await client.GetFromJsonAsync<Page>("/feed"))!;
        Assert.Equal(20, first.Posts.Count);
        Assert.NotNull(first.NextBefore);
        var second = (await client.GetFromJsonAsync<Page>($"/feed?before={first.NextBefore:O}"))!;

        var ids = first.Posts.Concat(second.Posts).Select(p => p.Id).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.All(mine, id => Assert.Contains(id, ids));
        // Newest first: the last post made opens the feed.
        Assert.Equal(mine[^1], first.Posts[0].Id);
    }
}
