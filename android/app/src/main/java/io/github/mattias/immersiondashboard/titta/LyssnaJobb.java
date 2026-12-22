package io.github.mattias.immersiondashboard.titta;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

import java.util.concurrent.Executors;

/**
 * Uploads what the phone has counted, so a sync on the computer finds it without anything being pressed here: every hour, and
 * within a minute after something was played (snart), as soon as there is a network. Android runs it even if the app is closed.
 */
public class LyssnaJobb extends JobService {
    private static final int ID = 4711, SNART = 4712;
    private static final long TIMME = 60 * 60 * 1000L;

    /** Schedules the hourly upload (it also survives a restart of the phone), unless that is already done. */
    static void planera(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return;
        JobInfo har = js.getPendingJob(ID);
        if (har != null && har.getIntervalMillis() == TIMME) return;
        try {
            js.schedule(new JobInfo.Builder(ID, new ComponentName(c, LyssnaJobb.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(TIMME).setPersisted(true).build());
        } catch (RuntimeException ignored) {
            // The upload then happens only when the screen is opened.
        }
    }

    /** One upload soon. Several calls in a row become one, a little after the last. */
    static void snart(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return;
        try {
            js.schedule(new JobInfo.Builder(SNART, new ComponentName(c, LyssnaJobb.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(15_000).setOverrideDeadline(60_000)
                .setBackoffCriteria(60_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).setPersisted(true).build());
        } catch (RuntimeException ignored) {
            // The hourly one takes it.
        }
    }

    @Override public boolean onStartJob(JobParameters p) {
        Executors.newSingleThreadExecutor().execute(() -> {
            Logg.av(this).spara();
            boolean fel = Drive.ladda(getApplicationContext(), false) != null;
            if (Lyssna.installerad(this) && Lyssna.tillat(this)) fel |= Drive.laddaLyssna(getApplicationContext()) != null;
            // Tried again later when it failed, but not when the user has never connected Google Drive.
            jobFinished(p, fel && p.getJobId() == SNART && Logg.av(this).drive.optLong("senast") > 0);
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }
}
