import com.satyam.jarvis.CloudRequest;
import com.satyam.jarvis.CloudHttp;
public class CloudRequestTest {
    static void check(boolean b){if(!b)throw new AssertionError();}
    static void rejects(Runnable r){try{r.run();throw new AssertionError("expected rejection");}catch(IllegalArgumentException expected){}}
    public static void main(String[] args)throws Exception{
        check(CloudRequest.ENDPOINT.equals("https://api.groq.com/openai/v1/chat/completions"));
        check(CloudRequest.MODEL.equals("openai/gpt-oss-20b"));
        String source="Hello \"quoted\"\\note\nनमस्ते";
        String payload=CloudRequest.payload(source);
        check(payload.contains("Hello \\\"quoted\\\"\\\\note\\nनमस्ते"));
        check(payload.contains("\"role\":\"user\""));
        check(payload.contains("\"max_completion_tokens\":512"));
        check(payload.contains("\"stream\":false"));
        check(!payload.contains("\"tools\"")&&!payload.contains("\"history\""));
        rejects(()->CloudRequest.payload(""));
        rejects(()->CloudRequest.payload("x".repeat(4001)));
        rejects(()->CloudRequest.payload("gsk_"+"example"));
        rejects(()->CloudRequest.payload("bad\u0000text"));
        rejects(()->CloudRequest.validateKey("invalid".toCharArray()));
        rejects(()->CloudRequest.validateKey(("gsk_"+"dummy sample").toCharArray()));
        char[] synthetic=("gsk_"+"unit-test-placeholder").toCharArray();
        CloudRequest.validateKey(synthetic);
        CloudRequest.clear(synthetic);
        check(synthetic[0]=='\0'&&synthetic[synthetic.length-1]=='\0');
        char[] cancelledKey=("gsk_"+"synthetic-cancel-test").toCharArray();
        CloudHttp call=new CloudHttp();call.cancel();
        // Cancellation occurs before the connection is created; no network request.
        try{call.ask("test",cancelledKey);throw new AssertionError("expected cancellation");}catch(java.io.IOException expected){}
        check(cancelledKey[0]=='\0');
        System.out.println("Cloud request tests passed: 15 checks; network not contacted");
    }
}
