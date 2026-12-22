import com.satyam.jarvis.VoicePrompts;
public class VoicePromptsTest {
    static void check(boolean b){if(!b)throw new AssertionError();}
    public static void main(String[] args){
        check(VoicePrompts.answer("timer","en-IN",true).startsWith("Sure!"));
        check(!VoicePrompts.answer("timer","en-IN",false).startsWith("Sure!"));
        check(VoicePrompts.answer("टाइमर","hi-IN",true).startsWith("जी!"));
        check(VoicePrompts.answer("नोट","hi-IN",false).contains("ऑर्गनाइज़र"));
        check(VoicePrompts.answer("documents","en-IN",false).contains("source citations"));
        check(VoicePrompts.answer("workflow","en-IN",false).contains("review"));
        check(VoicePrompts.answer("run shell command","en-IN",false).contains("local guide"));
        check(VoicePrompts.answer("क्या हाल है","hi-IN",false).contains("स्थानीय गाइड"));
        System.out.println("Voice prompt tests passed: 8 checks");
    }
}
