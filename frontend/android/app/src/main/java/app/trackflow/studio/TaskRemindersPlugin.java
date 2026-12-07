package app.trackflow.studio;

import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/**
 * Task reminders posted by the app itself, so that "Snooze" and "Dismiss" act in the notification shade
 * without opening the app (the stock local-notifications plugin opens the app on every action button).
 */
@CapacitorPlugin(name = "TaskReminders")
public class TaskRemindersPlugin extends Plugin {

    /** Replaces every scheduled reminder with this list: [{ id, title, body, at }], ids of all open tasks, button labels. */
    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray items = call.getArray("items", new JSArray());
        JSArray openIds = call.getArray("openIds", new JSArray());
        String snooze = call.getString("snoozeLabel", "Snooze");
        String dismiss = call.getString("dismissLabel", "Dismiss");
        try {
            Reminders.replaceAll(getContext(), items, openIds, snooze, dismiss);
            call.resolve();
        } catch (JSONException e) {
            call.reject("Bad reminder list", e);
        }
    }

    /** On sign-out: no more reminders, and the shown ones disappear. */
    @PluginMethod
    public void clear(PluginCall call) {
        Reminders.clear(getContext());
        call.resolve();
    }
}
