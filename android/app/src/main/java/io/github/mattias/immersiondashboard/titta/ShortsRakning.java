package io.github.mattias.immersiondashboard.titta;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which Short is on the screen, and for how long it has played, from the texts the YouTube app gives an accessibility service.
 * Works on positions and digits, never on words, since YouTube follows the phone's language. Pure, so it runs in the JVM unit tests.
 */
final class ShortsRakning {
    static final long TICK = 3000;
    private static final long MAX_STEG = 10_000, PAUS = 2500;

    /** A text on the screen and where it is. */
    static final class Text {
        final String s; final int vanster, topp, botten;
        Text(String s, int vanster, int topp, int botten) { this.s = s; this.vanster = vanster; this.topp = topp; this.botten = botten; }
    }

    private static final Pattern KANAL = Pattern.compile("@[\\p{L}\\p{M}\\p{N}_\\-.·]*[\\p{L}\\p{M}\\p{N}_\\-]"), TAL = Pattern.compile("\\d+");

    /**
     * The channel's row (picture, handle, subscribe button) is the first with a handle in it. Its texts can say more than the
     * handle, for example that the channel is verified, so the shortest handle in the row is the channel. The title is the first
     * text below the row that starts at its left edge.
     */
    static Regler.Info info(List<Text> texter) {
        String kanal = null;
        int vanster = 0, topp = 0, botten = 0;
        for (Text t : texter) {
            Matcher m = KANAL.matcher(t.s);
            boolean har = m.find();
            if (kanal == null) {
                if (!har) continue;
                kanal = m.group(); vanster = t.vanster; topp = t.topp; botten = t.botten;
            } else if (t.topp < botten && t.botten > topp) {
                if (har && m.group().length() < kanal.length()) kanal = m.group();
                vanster = Math.min(vanster, t.vanster);
            } else if (t.topp >= botten && t.vanster <= vanster) return Regler.kort(t.s, kanal);
        }
        return null;
    }

    /** "0 minutes 9 seconds of 0 minutes 42 seconds" in any language: the numbers in it. */
    static List<String> tal(String s) {
        List<String> ut = new ArrayList<>();
        if (s != null) for (Matcher m = TAL.matcher(s); m.find(); ) ut.add(m.group());
        return ut;
    }

    private static List<String> langd(List<String> t) { return t.subList(t.size() / 2, t.size()); }

    Regler.Info nu;
    private List<String> tal = new ArrayList<>();
    private long fran;
    private boolean spelar;

    /**
     * The seconds to give the Short that was on the screen until now (nu, read it before the call). info is what is there at
     * tid, or null for none, and lage is the text of the seek bar. Paused is when its numbers stand still.
     */
    double steg(long tid, Regler.Info info, String lage) {
        List<String> t = tal(lage);
        // The title is out of sight for a moment while the same Short goes on.
        if (info == null && nu != null && !t.isEmpty() && langd(t).equals(langd(tal))) info = nu;
        long dt = tid - fran;
        double sek = 0;
        boolean samma = nu != null && info != null && nu.id.equals(info.id);
        if (samma && t.equals(tal)) {
            if (dt < PAUS) return 0;
            spelar = false;
        } else if (samma) {
            sek = Math.min(dt, MAX_STEG) / 1000.0;
            spelar = true;
        } else {
            if (nu != null && spelar) sek = Math.min(dt, TICK) / 1000.0;
            spelar = !t.isEmpty();
        }
        nu = info; tal = t; fran = tid;
        return sek;
    }
}
