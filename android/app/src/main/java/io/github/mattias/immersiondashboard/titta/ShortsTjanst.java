package io.github.mattias.immersiondashboard.titta;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Rect;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.List;

/**
 * Counts Shorts in the YouTube app, which tells nothing about them through its media session. Optional: the user turns it on in
 * Android's accessibility settings. It gets events from YouTube only (res/xml/shorts.xml), reads only while a Short is on the
 * screen, and keeps the title, the channel and the seconds.
 */
public class ShortsTjanst extends AccessibilityService {
    private static final long MELLAN = 1000, UPPLADDNING = 5 * 60_000;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable tick = this::rakna;
    private final ShortsRakning r = new ShortsRakning();
    private long senast, senastUpp;
    private boolean nytt;

    static boolean pa(Context c) {
        String s = Settings.Secure.getString(c.getContentResolver(), "enabled_accessibility_services");
        return s != null && s.contains(new ComponentName(c, ShortsTjanst.class).flattenToString());
    }

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (SystemClock.elapsedRealtime() - senast >= MELLAN) rakna();
    }

    @Override public void onInterrupt() {}

    @Override public boolean onUnbind(Intent i) {
        h.removeCallbacks(tick);
        steg(SystemClock.elapsedRealtime(), null, null);
        return super.onUnbind(i);
    }

    private void rakna() {
        h.removeCallbacks(tick);
        long nu = senast = SystemClock.elapsedRealtime();
        List<ShortsRakning.Text> texter = new ArrayList<>();
        AccessibilityNodeInfo[] lage = new AccessibilityNodeInfo[1];
        AccessibilityNodeInfo rot = getSystemService(PowerManager.class).isInteractive() ? getRootInActiveWindow() : null;
        // An ordinary video that plays is counted by TittaTjanst.
        boolean kort = rot != null && rot.getPackageName() != null && Regler.YOUTUBE.contentEquals(rot.getPackageName())
            && !TittaTjanst.youtubeSpelar && !rot.findAccessibilityNodeInfosByViewId(Regler.YOUTUBE + ":id/reel_recycler").isEmpty();
        String l = null;
        if (kort) {
            las(rot, texter, lage, 0);
            // The bar moves without telling, so a fresh copy is asked for.
            if (lage[0] != null && lage[0].refresh() && lage[0].getContentDescription() != null) l = lage[0].getContentDescription().toString();
        }
        // Without the bar something covers the Short, such as the comments, and the texts are not its own.
        steg(nu, l != null ? ShortsRakning.info(texter) : null, l);
        if (kort) h.postDelayed(tick, ShortsRakning.TICK);
    }

    private void steg(long nu, Regler.Info info, String lage) {
        Regler.Info forra = r.nu;
        double sek = r.steg(nu, info, lage);
        Logg logg = Logg.av(this);
        if (sek > 0) { logg.lagg(forra, sek, sek); nytt = true; }
        if (r.nu != null && r.nu != forra) logg.sattSenaste("YouTube Shorts", r.nu.kanal + "\n" + r.nu.titel);
        if (nytt && (r.nu == null || nu - senastUpp > UPPLADDNING)) {
            nytt = false;
            senastUpp = nu;
            logg.spara();
            LyssnaJobb.snart(this);
        }
    }

    private static void las(AccessibilityNodeInfo n, List<ShortsRakning.Text> ut, AccessibilityNodeInfo[] lage, int djup) {
        if (n == null || djup > 60 || !n.isVisibleToUser()) return;
        CharSequence d = n.getContentDescription(), t = d != null && d.length() > 0 ? d : n.getText();
        if (n.getClassName() != null && "android.widget.SeekBar".contentEquals(n.getClassName())) lage[0] = n;
        else if (t != null && t.length() > 0) {
            Rect b = new Rect();
            n.getBoundsInScreen(b);
            ut.add(new ShortsRakning.Text(t.toString(), b.left, b.top, b.bottom));
        }
        for (int i = 0; i < n.getChildCount(); i++) las(n.getChild(i), ut, lage, djup + 1);
    }
}
