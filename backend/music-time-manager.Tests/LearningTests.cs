using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

/// <remarks>The catalog is site-wide and shared by every test: look up only what this test created.</remarks>
[Collection(ApiCollection.Name)]
public class LearningTests(ApiFactory factory)
{
    private record Video(Guid Id, string Title, string Url, string? BackupUrl);
    private record Step(Guid Id, string Title, string? Description, List<Video> Videos);
    private record Section(Guid Id, string Title, long? AvatarVersion, List<Step> Steps);
    private record Catalog(bool CanEdit, List<Section> Sections);
    private record Created(Guid Id);

    private const string YouTube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    private const string Rutube = "https://rutube.ru/video/0123456789abcdef0123456789abcdef/";

    private static async Task<Guid> Create(HttpClient client, string url, object body)
    {
        var response = await client.PostAsJsonAsync(url, body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<Created>())!.Id;
    }

    private static async Task<Catalog> Get(HttpClient client) =>
        (await client.GetFromJsonAsync<Catalog>("/learning"))!;

    [Fact]
    public async Task Admin_builds_a_section_with_ordered_steps_and_videos_everyone_reads()
    {
        var admin = await factory.GetAdminClient();
        var sectionId = await Create(admin, "/learning/sections", new { title = "  Сведение  " });
        var cleanup = await Create(admin, $"/learning/sections/{sectionId}/steps",
            new { title = "Очистка голоса", description = "Убираем шум" });
        var eq = await Create(admin, $"/learning/sections/{sectionId}/steps", new { title = "Эквализация" });
        await Create(admin, $"/learning/steps/{cleanup}/videos",
            new { title = "Шумодав", url = YouTube, backupUrl = Rutube });

        var reader = await factory.CreateApprovedClient();
        var catalog = await Get(reader);
        Assert.False(catalog.CanEdit);
        var section = Assert.Single(catalog.Sections, s => s.Id == sectionId);
        Assert.Equal("Сведение", section.Title);
        Assert.Equal([cleanup, eq], section.Steps.Select(s => s.Id));
        Assert.Equal("Убираем шум", section.Steps[0].Description);
        var video = Assert.Single(section.Steps[0].Videos);
        Assert.Equal((YouTube, Rutube), (video.Url, video.BackupUrl));

        var reorder = await admin.PutAsJsonAsync($"/learning/sections/{sectionId}/steps/order",
            new { ids = new[] { eq, cleanup } });
        Assert.Equal(HttpStatusCode.OK, reorder.StatusCode);
        var partial = await admin.PutAsJsonAsync($"/learning/sections/{sectionId}/steps/order", new { ids = new[] { eq } });
        Assert.Equal(HttpStatusCode.BadRequest, partial.StatusCode);
        Assert.Equal([eq, cleanup], (await Get(reader)).Sections.Single(s => s.Id == sectionId).Steps.Select(s => s.Id));

        // A section goes with its steps and videos.
        Assert.Equal(HttpStatusCode.OK, (await admin.DeleteAsync($"/learning/sections/{sectionId}")).StatusCode);
        Assert.DoesNotContain((await Get(reader)).Sections, s => s.Id == sectionId);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PatchAsJsonAsync($"/learning/steps/{eq}",
            new { title = "x" })).StatusCode);
    }

    [Fact]
    public async Task Only_the_admin_and_allowed_users_edit()
    {
        var admin = await factory.GetAdminClient();
        var user = await factory.CreateApprovedClient();
        var me = await user.GetMe();

        var denied = await user.PostAsJsonAsync("/learning/sections", new { title = "Битмейкинг" });
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await user.GetAsync("/learning/editors")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await user.PutAsJsonAsync($"/learning/editors/{me.Id}", new { canEdit = true })).StatusCode);

        Assert.Equal(HttpStatusCode.OK,
            (await admin.PutAsJsonAsync($"/learning/editors/{me.Id}", new { canEdit = true })).StatusCode);
        Assert.Contains(me.Id, (await admin.GetFromJsonAsync<List<Guid>>("/learning/editors"))!);
        Assert.True((await Get(user)).CanEdit);
        var sectionId = await Create(user, "/learning/sections", new { title = "Битмейкинг" });

        Assert.Equal(HttpStatusCode.OK,
            (await admin.PutAsJsonAsync($"/learning/editors/{me.Id}", new { canEdit = false })).StatusCode);
        Assert.False((await Get(user)).CanEdit);
        Assert.Equal(HttpStatusCode.Forbidden, (await user.DeleteAsync($"/learning/sections/{sectionId}")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await admin.PutAsJsonAsync($"/learning/editors/{Guid.NewGuid()}", new { canEdit = true })).StatusCode);
        await admin.DeleteAsync($"/learning/sections/{sectionId}");
    }

    [Theory]
    [InlineData("https://youtu.be/dQw4w9WgXcQ", null, HttpStatusCode.OK)]
    [InlineData("https://vkvideo.ru/video-1_2", "", HttpStatusCode.OK)]
    [InlineData("https://evil.example/youtube.com", null, HttpStatusCode.BadRequest)]
    [InlineData("javascript:alert(1)", null, HttpStatusCode.BadRequest)]
    [InlineData("", null, HttpStatusCode.BadRequest)]
    [InlineData(YouTube, "https://notyoutube.com/x", HttpStatusCode.BadRequest)]
    public async Task Only_youtube_rutube_and_vk_links_are_accepted(string url, string? backupUrl,
        HttpStatusCode expected)
    {
        var admin = await factory.GetAdminClient();
        var sectionId = await Create(admin, "/learning/sections", new { title = "Links" });
        var stepId = await Create(admin, $"/learning/sections/{sectionId}/steps", new { title = "Step" });

        var response = await admin.PostAsJsonAsync($"/learning/steps/{stepId}/videos",
            new { title = "Video", url, backupUrl });
        Assert.Equal(expected, response.StatusCode);
        await admin.DeleteAsync($"/learning/sections/{sectionId}");
    }

    [Fact]
    public async Task Editors_set_a_section_picture_everyone_sees()
    {
        byte[] png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];
        MultipartFormDataContent File(byte[] data)
        {
            var content = new ByteArrayContent(data);
            content.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            return new MultipartFormDataContent { { content, "file", "cover.png" } };
        }
        var admin = await factory.GetAdminClient();
        var reader = await factory.CreateApprovedClient();
        var sectionId = await Create(admin, "/learning/sections", new { title = "Pictures" });

        Assert.Equal(HttpStatusCode.Forbidden, (await reader.PutAsync($"/learning/sections/{sectionId}/avatar", File(png))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsync($"/learning/sections/{sectionId}/avatar", File([1, 2, 3]))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsync($"/learning/sections/{sectionId}/avatar", File(png))).StatusCode);

        Assert.NotNull((await Get(reader)).Sections.Single(s => s.Id == sectionId).AvatarVersion);
        Assert.Equal(png, await reader.GetByteArrayAsync($"/learning/sections/{sectionId}/avatar"));

        Assert.Equal(HttpStatusCode.OK, (await admin.DeleteAsync($"/learning/sections/{sectionId}/avatar")).StatusCode);
        Assert.Null((await Get(reader)).Sections.Single(s => s.Id == sectionId).AvatarVersion);
        Assert.Equal(HttpStatusCode.NotFound, (await reader.GetAsync($"/learning/sections/{sectionId}/avatar")).StatusCode);
        await admin.DeleteAsync($"/learning/sections/{sectionId}");
    }
}
