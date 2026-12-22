package com.satyam.jarvis;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.HttpsURLConnection;

/** One-shot manual HTTPS request. Cancellation does not retract already-sent data. */
public final class CloudHttp{
    private final AtomicBoolean cancelled=new AtomicBoolean(false);
    private volatile HttpsURLConnection connection;
    public void cancel(){cancelled.set(true);HttpsURLConnection c=connection;if(c!=null)c.disconnect();}
    public String ask(String exactPrompt,char[] key)throws IOException{
        try{
            CloudRequest.validateKey(key);
            byte[] body=CloudRequest.payload(exactPrompt).getBytes(StandardCharsets.UTF_8);
            if(cancelled.get())throw new IOException("Request cancelled.");
            URL url=new URL(CloudRequest.ENDPOINT);
            HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
            connection=c;
            if(cancelled.get()){c.disconnect();throw new IOException("Request cancelled.");}
            // Platform-default HTTPS certificate and hostname verification are retained.
            c.setConnectTimeout(10_000);
            c.setReadTimeout(15_000);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Connection","close");
            c.setRequestProperty("Content-Type","application/json; charset=utf-8");
            c.setRequestProperty("Accept","application/json");
            c.setRequestProperty("Authorization","Bearer "+new String(key));
            CloudRequest.clear(key);
            c.setFixedLengthStreamingMode(body.length);
            long deadline=System.nanoTime()+35_000_000_000L;
            try(OutputStream out=c.getOutputStream()){out.write(body);}
            int status=c.getResponseCode();
            if(status!=200)throw new IOException(status==401||status==403?"Provider rejected the key or access.":status==429?"Provider rate limit reached.":"Provider request failed.");
            long n=c.getContentLengthLong();
            if(n>CloudRequest.MAX_RESPONSE_BYTES)throw new IOException("Provider response exceeds the size limit.");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buffer=new byte[4096];int count,total=0;
                while((count=in.read(buffer))!=-1){
                    if(cancelled.get()||System.nanoTime()>deadline)throw new IOException("Request cancelled or timed out.");
                    total+=count;if(total>CloudRequest.MAX_RESPONSE_BYTES)throw new IOException("Provider response exceeds the size limit.");
                    out.write(buffer,0,count);
                }
                return out.toString(StandardCharsets.UTF_8.name());
            }
        }finally{
            CloudRequest.clear(key);
            HttpsURLConnection c=connection;connection=null;if(c!=null)c.disconnect();
        }
    }
}
