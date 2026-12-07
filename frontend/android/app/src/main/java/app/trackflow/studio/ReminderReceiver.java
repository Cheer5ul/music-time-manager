package app.trackflow.studio;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarm firing, the "Snooze" and "Dismiss" buttons, and reboots. Runs without opening the app. */
public class ReminderReceiver extends BroadcastReceiver {
    static final String FIRE = "app.trackflow.studio.REMINDER_FIRE";
    static final String SNOOZE = "app.trackflow.studio.REMINDER_SNOOZE";
    static final String DISMISS = "app.trackflow.studio.REMINDER_DISMISS";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (action == null) return;
        switch (action) {
            case FIRE -> Reminders.post(context, intent);
            case SNOOZE -> Reminders.snooze(context, intent);
            case DISMISS -> context.getSystemService(NotificationManager.class).cancel(intent.getIntExtra("id", 0));
            case Intent.ACTION_BOOT_COMPLETED, "android.intent.action.QUICKBOOT_POWERON" -> Reminders.restore(context);
            default -> { }
        }
    }
}
