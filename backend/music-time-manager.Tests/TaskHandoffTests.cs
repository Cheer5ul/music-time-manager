using System.Net;
using System.Net.Http.Json;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class TaskHandoffTests(ApiFactory factory)
{
    private record Named(Guid Id);
    private record ListedTask(Guid Id, List<Named> Assignees, Named? HandoffTo = null);
    private record Handoff(Guid Id, Guid TaskId, string Kind, string State, Guid FromUserId, string FromName,
        Guid? ToUserId, string? ToName, bool CanRespond);
    private record Inbox(List<Handoff> Items, int Unread);
    private record Invite(string Code);

    /// <summary>A project with three members and one task assigned to the owner.</summary>
    private async Task<(string g, Guid taskId, HttpClient owner, Guid ownerId, HttpClient a, Guid aId, HttpClient b, Guid bId)>
        Setup()
    {
        var owner = await factory.CreateApprovedClient();
        var groupId = await owner.CreateGroup();
        var g = $"/groups/{groupId}";
        var a = await factory.CreateApprovedClient();
        var b = await factory.CreateApprovedClient();
        var invite = await (await owner.PostAsJsonAsync($"{g}/invites", new { })).Content.ReadFromJsonAsync<Invite>();
        foreach (var guest in new[] { a, b })
            Assert.Equal(HttpStatusCode.OK, (await guest.PostAsJsonAsync("/groups/join", new { code = invite!.Code })).StatusCode);

        var ownerId = (await owner.GetMe()).Id;
        await owner.PostAsJsonAsync($"{g}/tasks", new { title = "Record vocals", dueDate = DateTime.UtcNow.AddDays(2) });
        var taskId = (await owner.GetFromJsonAsync<List<ListedTask>>($"{g}/tasks"))!.Single().Id;
        await owner.PutAsJsonAsync($"{g}/tasks/{taskId}/assignees", new { userIds = new[] { ownerId } });
        return (g, taskId, owner, ownerId, a, (await a.GetMe()).Id, b, (await b.GetMe()).Id);
    }

    private static async Task<List<Guid>> Assignees(HttpClient client, string g, Guid taskId) =>
        (await client.GetFromJsonAsync<List<ListedTask>>($"{g}/tasks"))!.Single(t => t.Id == taskId)
        .Assignees.Select(x => x.Id).ToList();

    [Fact]
    public async Task Offer_keeps_the_task_with_the_author_until_accepted()
    {
        var (g, taskId, owner, ownerId, a, aId, b, _) = await Setup();

        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsJsonAsync($"{g}/tasks/{taskId}/handoffs", new { toUserId = aId })).StatusCode);
        // One open offer at a time.
        Assert.Equal(HttpStatusCode.Conflict, (await owner.PostAsJsonAsync($"{g}/tasks/{taskId}/handoffs", new { toUserId = aId })).StatusCode);
        Assert.Equal([ownerId], await Assignees(owner, g, taskId));
        // Lists show who the task is being handed to.
        Assert.Equal(aId, (await owner.GetFromJsonAsync<List<ListedTask>>($"{g}/tasks"))!.Single().HandoffTo?.Id);

        var inbox = (await a.GetFromJsonAsync<Inbox>("/me/notifications"))!;
        var offer = Assert.Single(inbox.Items);
        Assert.Equal(("Offer", "Open", true, 1), (offer.Kind, offer.State, offer.CanRespond, inbox.Unread));
        // Only the target answers.
        Assert.Equal(HttpStatusCode.NotFound, (await b.PostAsync($"{g}/handoffs/{offer.Id}/accept", null)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await a.PostAsync($"{g}/handoffs/{offer.Id}/accept", null)).StatusCode);
        Assert.Equal([aId], await Assignees(owner, g, taskId));
        Assert.Null((await owner.GetFromJsonAsync<List<ListedTask>>($"{g}/tasks"))!.Single().HandoffTo);
        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsync($"{g}/handoffs/{offer.Id}/accept", null)).StatusCode);

        // The author hears back; the target's own answer is not unread news.
        var ownerInbox = (await owner.GetFromJsonAsync<Inbox>("/me/notifications"))!;
        Assert.Equal(("Accepted", 1), (Assert.Single(ownerInbox.Items).State, ownerInbox.Unread));
        await owner.PostAsync("/me/notifications/seen", null);
        Assert.Equal(0, (await owner.GetFromJsonAsync<Inbox>("/me/notifications"))!.Unread);

        var history = (await owner.GetFromJsonAsync<List<Handoff>>($"{g}/tasks/{taskId}/handoffs"))!;
        Assert.Equal((ownerId, aId, "Accepted"), (history.Single().FromUserId, history.Single().ToUserId, history.Single().State));
    }

    [Fact]
    public async Task Declined_offer_changes_nothing_and_cancel_works()
    {
        var (g, taskId, owner, ownerId, a, aId, _, bId) = await Setup();
        await owner.PostAsJsonAsync($"{g}/tasks/{taskId}/handoffs", new { toUserId = aId });
        var offer = (await a.GetFromJsonAsync<Inbox>("/me/notifications"))!.Items.Single();
        Assert.Equal(HttpStatusCode.OK, (await a.PostAsync($"{g}/handoffs/{offer.Id}/decline", null)).StatusCode);
        Assert.Equal([ownerId], await Assignees(owner, g, taskId));

        await owner.PostAsJsonAsync($"{g}/tasks/{taskId}/handoffs", new { toUserId = bId });
        var second = (await owner.GetFromJsonAsync<List<Handoff>>($"{g}/tasks/{taskId}/handoffs"))!.Last();
        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync($"{g}/handoffs/{second.Id}/cancel", null)).StatusCode);

        var states = (await owner.GetFromJsonAsync<List<Handoff>>($"{g}/tasks/{taskId}/handoffs"))!.Select(h => h.State);
        Assert.Equal(["Declined", "Cancelled"], states);

        // A member who left the project no longer sees its tasks in notifications.
        Assert.NotEmpty((await a.GetFromJsonAsync<Inbox>("/me/notifications"))!.Items);
        Assert.Equal(HttpStatusCode.OK, (await a.DeleteAsync($"{g}/members/{aId}")).StatusCode);
        Assert.Empty((await a.GetFromJsonAsync<Inbox>("/me/notifications"))!.Items);
    }

    [Fact]
    public async Task Dropped_task_goes_to_whoever_takes_it_first()
    {
        var (g, taskId, owner, ownerId, a, aId, b, _) = await Setup();
        // An offer still waiting is withdrawn by the drop.
        await owner.PostAsJsonAsync($"{g}/tasks/{taskId}/handoffs", new { toUserId = aId });

        Assert.Equal(HttpStatusCode.OK, (await owner.PostAsync($"{g}/tasks/{taskId}/handoffs/drop", null)).StatusCode);
        Assert.Empty(await Assignees(owner, g, taskId));

        var drop = (await b.GetFromJsonAsync<Inbox>("/me/notifications"))!.Items.Single();
        Assert.Equal(("Drop", true), (drop.Kind, drop.CanRespond));
        Assert.Equal(HttpStatusCode.OK, (await b.PostAsync($"{g}/handoffs/{drop.Id}/take", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await a.PostAsync($"{g}/handoffs/{drop.Id}/take", null)).StatusCode);
        Assert.Equal([(await b.GetMe()).Id], await Assignees(owner, g, taskId));

        var history = (await owner.GetFromJsonAsync<List<Handoff>>($"{g}/tasks/{taskId}/handoffs"))!;
        Assert.Equal(["Offer:Cancelled", "Drop:Accepted"], history.Select(h => $"{h.Kind}:{h.State}"));
        Assert.Equal("Accepted", (await owner.GetFromJsonAsync<Inbox>("/me/notifications"))!.Items.Single().State);
    }

    [Fact]
    public async Task Only_an_assignee_hands_off_and_never_in_a_personal_list()
    {
        var (g, taskId, _, ownerId, a, _, _, _) = await Setup();
        Assert.Equal(HttpStatusCode.Forbidden, (await a.PostAsync($"{g}/tasks/{taskId}/handoffs/drop", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await a.PostAsJsonAsync($"{g}/tasks/{taskId}/handoffs", new { toUserId = ownerId })).StatusCode);

        var solo = await factory.CreateApprovedClient();
        var p = $"/groups/{await solo.CreateGroup()}";
        var soloId = (await solo.GetMe()).Id;
        await solo.PostAsJsonAsync($"{p}/tasks", new { title = "Alone", dueDate = DateTime.UtcNow.AddDays(2) });
        var id = (await solo.GetFromJsonAsync<List<ListedTask>>($"{p}/tasks"))!.Single().Id;
        await solo.PutAsJsonAsync($"{p}/tasks/{id}/assignees", new { userIds = new[] { soloId } });
        Assert.Equal(HttpStatusCode.BadRequest, (await solo.PostAsync($"{p}/tasks/{id}/handoffs/drop", null)).StatusCode);

        // Outsiders see nothing.
        Assert.Equal(HttpStatusCode.NotFound, (await solo.GetAsync($"{g}/tasks/{taskId}/handoffs")).StatusCode);
    }
}
