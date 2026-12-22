package com.satyam.jarvis;

import java.util.Locale;

/** A deterministic local guide, not a conversational language model or command runner. */
public final class VoicePrompts {
    private VoicePrompts(){}
    public static String answer(String prompt, String language, boolean friendly) {
        String q=Portable.checked(prompt,300,false).toLowerCase(Locale.ROOT);
        boolean hi="hi-IN".equals(language);
        String intro=hi?(friendly?"जी! ":""):friendly?"Sure! ":"";
        if(q.contains("timer")||q.contains("टाइमर")||q.contains("समय"))
            return intro+(hi?"होम टैब में समय भरें और समीक्षा करके टाइमर शुरू करें।":"Open Home, enter a duration, and review before starting the timer.");
        if(q.contains("knowledge")||q.contains("search")||q.contains("document")||q.contains("खोज")||q.contains("दस्तावेज"))
            return intro+(hi?"नॉलेज टैब में फ़ाइल चुनें और स्थानीय खोज करें। परिणाम स्रोत के साथ दिखते हैं।":"Open Knowledge, select your file, and search locally. Results include source citations.");
        if(q.contains("note")||q.contains("task")||q.contains("memory")||q.contains("नोट")||q.contains("कार्य")||q.contains("याद"))
            return intro+(hi?"ऑर्गनाइज़र में नोट, कार्य या मेमोरी लिखें और मंजूरी देकर सहेजें।":"Open Organizer to enter and approve a note, task, or memory.");
        if(q.contains("workflow")||q.contains("वर्कफ़्लो")||q.contains("वर्कफ्लो"))
            return intro+(hi?"वर्कफ़्लो में चरण जोड़ें, ठीक से पढ़ें और फिर मंजूरी दें।":"Open Workflow, add steps, review the exact values, and approve if correct.");
        if(q.contains("hello")||q.contains("नमस्ते")||q.equals("hi"))
            return intro+(hi?"नमस्ते। मैं स्थानीय सुविधाओं में आपकी मदद कर सकता हूँ।":"Hello. I can guide you through the local features.");
        return intro+(hi?"मैं अभी स्थानीय गाइड हूँ, सामान्य एआई चैट नहीं। टाइमर, खोज, नोट या वर्कफ़्लो के बारे में पूछें।":"I am a local guide, not general AI chat. Ask about timers, search, notes, or workflows.");
    }
}
