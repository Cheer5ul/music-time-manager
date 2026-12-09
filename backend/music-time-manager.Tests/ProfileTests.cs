using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class ProfileTests(ApiFactory factory)
{
    private record Me(Guid Id, string Username, long? AvatarVersion, DateTime? OnboardingDoneAt);
    private record Avatar(long AvatarVersion);
    private record MyTask(Guid Id, string Title, Guid GroupId, string GroupName);
    private record GroupTask(Guid Id);

    // Smallest valid PNG header plus filler: the server checks magic bytes, not the extension.
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];

    private static MultipartFormDataContent File(byte[] data, string contentType = "image/png")
    {
        var content = new ByteArrayContent(data);
        content.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        return new MultipartFormDataContent { { content, "file", "avatar.png" } };
    }

    [Fact]
    public async Task Avatar_upload_read_and_remove()
    {
        var client = await factory.CreateApprovedClient();
        var me = await client.GetFromJsonAsync<Me>("/auth/me");
        Assert.Null(me!.AvatarVersion);

        var upload = await client.PutAsync("/users/me/avatar", File(Png));
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var version = (await upload.Content.ReadFromJsonAsync<Avatar>())!.AvatarVersion;
        Assert.Equal(version, (await client.GetFromJsonAsync<Me>("/auth/me"))!.AvatarVersion);

        // Another approved user can see it (shown next to tasks), with the real content type.
        var other = await factory.CreateApprovedClient();
        var image = await other.GetAsync($"/users/{me.Id}/avatar?v={version}");
        Assert.Equal(HttpStatusCode.OK, image.StatusCode);
        Assert.Equal("image/png", image.Content.Headers.ContentType!.MediaType);
        Assert.Equal(Png, await image.Content.ReadAsByteArrayAsync());

        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync("/users/me/avatar")).StatusCode);
        Assert.Null((await client.GetFromJsonAsync<Me>("/auth/me"))!.AvatarVersion);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/users/{me.Id}/avatar")).StatusCode);
    }

    private record Project(Guid Id, long? AvatarVersion);

    [Fact]
    public async Task Any_member_sets_the_project_picture_and_outsiders_cannot_see_it()
    {
        var owner = await factory.CreateApprovedClient();
        var groupId = await owner.CreateGroup("Covers");
        var invite = await (await owner.PostAsJsonAsync($"/groups/{groupId}/invites", new { }))
            .Content.ReadFromJsonAsync<Dictionary<string, object>>();
        var member = await factory.CreateApprovedClient();
        await member.PostAsJsonAsync("/groups/join", new { code = invite!["code"].ToString() });
        var stranger = await factory.CreateApprovedClient();

        // Outsiders cannot change it, and HTML posing as an image is refused.
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.PutAsync($"/groups/{groupId}/avatar", File(Png))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await owner.PutAsync($"/groups/{groupId}/avatar", File("<script>alert(1)</script>"u8.ToArray()))).StatusCode);

        var upload = await member.PutAsync($"/groups/{groupId}/avatar", File(Png));
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var version = (await upload.Content.ReadFromJsonAsync<Avatar>())!.AvatarVersion;
        var listed = (await member.GetFromJsonAsync<List<Project>>("/groups"))!.Single(g => g.Id == groupId);
        Assert.Equal(version, listed.AvatarVersion);

        var image = await member.GetAsync($"/groups/{groupId}/avatar?v={version}");
        Assert.Equal("image/png", image.Content.Headers.ContentType!.MediaType);
        Assert.Equal(Png, await image.Content.ReadAsByteArrayAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/groups/{groupId}/avatar")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await owner.DeleteAsync($"/groups/{groupId}/avatar")).StatusCode);
        // The personal list is not a project: no picture there.
        var personal = (await owner.GetFromJsonAsync<Dictionary<string, Guid>>("/me/personal"))!["groupId"];
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PutAsync($"/groups/{personal}/avatar", File(Png))).StatusCode);
        Assert.Null((await owner.GetFromJsonAsync<Project>($"/groups/{groupId}"))!.AvatarVersion);
        Assert.Equal(HttpStatusCode.NotFound, (await member.GetAsync($"/groups/{groupId}/avatar")).StatusCode);
    }

    [Fact]
    public async Task Onboarding_flag_is_stored_on_the_account()
    {
        var client = await factory.CreateApprovedClient();
        Assert.Null((await client.GetFromJsonAsync<Me>("/auth/me"))!.OnboardingDoneAt);

        Assert.Equal(HttpStatusCode.OK, (await client.PutAsync("/users/me/onboarding", null)).StatusCode);
        Assert.NotNull((await client.GetFromJsonAsync<Me>("/auth/me"))!.OnboardingDoneAt);

        // "Show the guide again" in settings.
        Assert.Equal(HttpStatusCode.OK, (await client.DeleteAsync("/users/me/onboarding")).StatusCode);
        Assert.Null((await client.GetFromJsonAsync<Me>("/auth/me"))!.OnboardingDoneAt);
    }

    [Fact]
    public async Task Non_image_or_huge_avatar_is_rejected()
    {
        var client = await factory.CreateApprovedClient();

        // HTML pretending to be an image must never be stored and served back.
        var html = "<script>alert(1)</script>"u8.ToArray();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsync("/users/me/avatar", File(html))).StatusCode);

        var huge = new byte[600 * 1024];
        Png.CopyTo(huge, 0);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsync("/users/me/avatar", File(huge))).StatusCode);
    }

    [Fact]
    public async Task My_tasks_span_my_projects_only()
    {
        var me = await factory.CreateApprovedClient();
        var meId = (await me.GetMe()).Id;
        var a = await me.CreateGroup("Alpha");
        var b = await me.CreateGroup("Beta");
        await me.PostAsJsonAsync($"/groups/{a}/tasks", new { title = "Mine in A", dueDate = DateTime.UtcNow.AddDays(1) });
        await me.PostAsJsonAsync($"/groups/{b}/tasks", new { title = "Unassigned in B", dueDate = DateTime.UtcNow.AddDays(2) });
        var mineId = (await me.GetFromJsonAsync<List<GroupTask>>($"/groups/{a}/tasks"))!.Single().Id;
        await me.PutAsJsonAsync($"/groups/{a}/tasks/{mineId}/assignees", new { userIds = new[] { meId } });

        // A stranger's project never leaks in.
        var stranger = await factory.CreateApprovedClient();
        var s = await stranger.CreateGroup("Secret");
        await stranger.PostAsJsonAsync($"/groups/{s}/tasks", new { title = "Not yours", dueDate = DateTime.UtcNow.AddDays(1) });

        var all = (await me.GetFromJsonAsync<List<MyTask>>("/me/tasks"))!;
        Assert.Equal(["Mine in A", "Unassigned in B"], all.Select(t => t.Title));
        Assert.Equal("Alpha", all[0].GroupName);

        var assigned = (await me.GetFromJsonAsync<List<MyTask>>("/me/tasks?assignedOnly=true"))!;
        Assert.Equal("Mine in A", Assert.Single(assigned).Title);
    }

    private record Personal(Guid GroupId);
    private record GroupItem(Guid Id);

    [Fact]
    public async Task Personal_list_is_private_and_not_a_project()
    {
        var me = await factory.CreateApprovedClient();
        var first = (await me.GetFromJsonAsync<Personal>("/me/personal"))!.GroupId;
        var again = (await me.GetFromJsonAsync<Personal>("/me/personal"))!.GroupId;
        Assert.Equal(first, again);

        // Hidden from the projects list, but tasks work and show up in my tasks.
        Assert.DoesNotContain((await me.GetFromJsonAsync<List<GroupItem>>("/groups"))!, g => g.Id == first);
        var create = await me.PostAsJsonAsync($"/groups/{first}/tasks", new { title = "Buy strings", dueDate = DateTime.UtcNow.AddDays(1) });
        Assert.Equal(HttpStatusCode.OK, create.StatusCode);
        Assert.Contains((await me.GetFromJsonAsync<List<MyTask>>("/me/tasks"))!, t => t.Title == "Buy strings" && t.GroupId == first);

        // Cannot be shared, renamed, left or deleted.
        Assert.Equal(HttpStatusCode.BadRequest, (await me.PostAsJsonAsync($"/groups/{first}/invites", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await me.PatchAsJsonAsync($"/groups/{first}", new { name = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await me.DeleteAsync($"/groups/{first}")).StatusCode);
        var meId = (await me.GetMe()).Id;
        Assert.Equal(HttpStatusCode.BadRequest, (await me.DeleteAsync($"/groups/{first}/members/{meId}")).StatusCode);

        // Nobody else can see it.
        var other = await factory.CreateApprovedClient();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/groups/{first}/tasks")).StatusCode);
        Assert.NotEqual(first, (await other.GetFromJsonAsync<Personal>("/me/personal"))!.GroupId);
    }
}
