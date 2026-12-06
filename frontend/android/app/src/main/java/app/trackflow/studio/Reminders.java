package app.trackflow.studio;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Scheduling, posting and the shade buttons of task reminders. The list is kept to survive reboots. */
final class Reminders {
    static final String CHANNEL = "reminders";
    static final long SNOOZE_MS = 5 * 60_000L;
    private static final String PREFS = "task_reminders";
    // Distinct PendingIntent request codes per purpose (id * 4 + salt), or Android would treat them as one:
    // a list refresh would then also cancel a snoozed reminder.
    private static final int FIRE_SALT = 0;
    private static final int SNOOZE_BUTTON_SALT = 1;
    private static final int DISMISS_BUTTON_SALT = 2;
    private static final int SNOOZE_FIRE_SALT = 3;

    private Reminders() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** openIds: every open task of the user, also those whose reminder time has passed (they may be snoozed). */
    static void replaceAll(Context context, JSONArray items, JSONArray openIds, String snoozeLabel, String dismissLabel) throws JSONException {
        java.util.Set<Integer> keep = new java.util.HashSet<>();
        for (int i = 0; i < openIds.length(); i++) keep.add(openIds.getInt(i));
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        for (JSONObject old : stored(context)) {
            alarms.cancel(broadcast(context, ReminderReceiver.FIRE, old, FIRE_SALT));
            // The stored list may lose an item whose time passed: keep it while snoozed, so a later list still covers it.
            if (keep.contains(old.optInt("id")) && !containsId(items, old.optInt("id"))) items.put(old);
            // A snoozed reminder survives a refresh of the list, unless its task is gone (done, deleted, unassigned).
            if (!keep.contains(old.optInt("id"))) alarms.cancel(broadcast(context, ReminderReceiver.FIRE, old, SNOOZE_FIRE_SALT));
        }
        prefs(context).edit()
            .putString("items", items.toString())
            .putString("snooze", snoozeLabel)
            .putString("dismiss", dismissLabel)
            .apply();
        long now = System.currentTimeMillis();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            if (item.getLong("at") > now) setAlarm(context, item, item.getLong("at"), FIRE_SALT);
        }
    }

    static void clear(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        for (JSONObject item : stored(context)) {
            alarms.cancel(broadcast(context, ReminderReceiver.FIRE, item, FIRE_SALT));
            alarms.cancel(broadcast(context, ReminderReceiver.FIRE, item, SNOOZE_FIRE_SALT));
        }
        prefs(context).edit().clear().apply();
        context.getSystemService(NotificationManager.class).cancelAll();
    }

    /** After a reboot the system has dropped every alarm: set the future ones again. */
    static void restore(Context context) {
        long now = System.currentTimeMillis();
        for (JSONObject item : stored(context)) {
            long at = item.optLong("at");
            if (at > now) setAlarm(context, item, at, FIRE_SALT);
        }
    }

    static void snooze(Context context, Intent intent) {
        int id = intent.getIntExtra("id", 0);
        context.getSystemService(NotificationManager.class).cancel(id);
        JSONObject item = fromIntent(intent);
        if (item != null) setAlarm(context, item, System.currentTimeMillis() + SNOOZE_MS, SNOOZE_FIRE_SALT);
    }

    static void post(Context context, Intent intent) {
        JSONObject item = fromIntent(intent);
        if (item == null) return;
        int id = item.optInt("id");
        SharedPreferences prefs = prefs(context);

        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(item.optString("title"))
            .setContentText(item.optString("body"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(context, id, open, flags()))
            .addAction(0, prefs.getString("snooze", "Snooze"), button(context, ReminderReceiver.SNOOZE, item))
            .addAction(0, prefs.getString("dismiss", "Dismiss"), button(context, ReminderReceiver.DISMISS, item));
        Notification notification = builder.build();
        context.getSystemService(NotificationManager.class).notify(id, notification);
    }

    private static void setAlarm(Context context, JSONObject item, long at, int salt) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent fire = broadcast(context, ReminderReceiver.FIRE, item, salt);
        // Exact needs the "Alarms & reminders" permission on Android 12+; without it the system may deliver late.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms())
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
        else
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
    }

    private static boolean containsId(JSONArray items, int id) {
        for (int i = 0; i < items.length(); i++) if (items.optJSONObject(i).optInt("id") == id) return true;
        return false;
    }

    private static PendingIntent button(Context context, String action, JSONObject item) {
        return broadcast(context, action, item, action.equals(ReminderReceiver.SNOOZE) ? SNOOZE_BUTTON_SALT : DISMISS_BUTTON_SALT);
    }

    private static PendingIntent broadcast(Context context, String action, JSONObject item, int salt) {
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(action);
        intent.putExtra("id", item.optInt("id"));
        intent.putExtra("item", item.toString());
        return PendingIntent.getBroadcast(context, item.optInt("id") * 4 + salt, intent, flags());
    }

    private static int flags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    private static JSONObject fromIntent(Intent intent) {
        try {
            String raw = intent.getStringExtra("item");
            return raw == null ? null : new JSONObject(raw);
        } catch (JSONException e) {
            return null;
        }
    }

    private static java.util.List<JSONObject> stored(Context context) {
        java.util.List<JSONObject> list = new java.util.ArrayList<>();
        try {
            JSONArray items = new JSONArray(prefs(context).getString("items", "[]"));
            for (int i = 0; i < items.length(); i++) list.add(items.getJSONObject(i));
        } catch (JSONException ignored) {
            // A broken list means nothing to restore; the app writes a fresh one on its next start.
        }
        return list;
    }
}
