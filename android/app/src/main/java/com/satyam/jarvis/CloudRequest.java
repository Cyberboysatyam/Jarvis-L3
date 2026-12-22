package com.satyam.jarvis;

import java.util.Arrays;

/** Fixed destination and plain single-message payload; never reads local files or application storage. */
public final class CloudRequest {
    public static final String ENDPOINT="https://api.groq.com/openai/v1/chat/completions";
    public static final String MODEL="openai/gpt-oss-20b";
    public static final int MAX_PROMPT=4000;
    public static final int MAX_RESPONSE_BYTES=262144;
    private CloudRequest(){}
    public static String prompt(String text){
        String result=Portable.checked(text,MAX_PROMPT,true);
        if(result.contains("gsk_"))throw new IllegalArgumentException("Remove API keys from the prompt.");
        return result;
    }
    public static void validateKey(char[] key){
        if(key==null||key.length<12||key.length>256||key[0]!='g'||key[1]!='s'||key[2]!='k'||key[3]!='_')
            throw new IllegalArgumentException("Enter a Groq API key in the password field.");
        for(char c:key)if(c<33||c>126)throw new IllegalArgumentException("API key contains unsupported characters.");
    }
    private static String quote(String s){
        StringBuilder out=new StringBuilder();
        out.append('"');
        for(char c:s.toCharArray()){
            switch(c){
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> out.append(c);
            }
        }
        return out.append('"').toString();
    }
    public static String payload(String exactReviewedPrompt){
        return "{\"model\":"+quote(MODEL)+",\"messages\":[{\"role\":\"user\",\"content\":"+quote(prompt(exactReviewedPrompt))+"}],\"max_completion_tokens\":512,\"stream\":false}";
    }
    public static void clear(char[] key){if(key!=null)Arrays.fill(key,'\0');}
}
