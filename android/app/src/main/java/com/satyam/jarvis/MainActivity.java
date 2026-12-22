package com.satyam.jarvis;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.graphics.pdf.PdfRenderer;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.os.Handler;
import android.provider.OpenableColumns;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.*;
import java.io.*;
import java.nio.charset.*;
import java.util.*;
import org.json.*;

public final class MainActivity extends Activity {
    private static final int BG=0xFF0B111D, CARD=0xFF142235, CYAN=0xFF45E7FA, TEXT=0xFFE6F3FF, DIM=0xFF9DB0C5;
    private static final int SELECT_DOC=41, IMPORT_FLOW=42, EXPORT_FLOW=43, SELECT_PDF=44, SPEAK_PROMPT=45;
    private static final int MAX_DOC_BYTES=640_000, MAX_DOC_CHARS=160_000, MAX_RECORDS=500;
    private final Handler handler=new Handler();
    private SharedPreferences prefs;
    private JSONArray docs,records;
    private LinearLayout main, panel;
    private String tab="Home", workflowName="";
    private final ArrayList<Portable.Step> draft=new ArrayList<>();
    private TextView timerLabel;
    private Portable.Workflow exportSnapshot;
    private TextToSpeech tts;
    private boolean ttsReady=false, ttsTried=false, pdfBusy=false;
    private String voiceLanguage="en-IN", voiceTone="Friendly", voiceName="", voicePrompt="", voiceAnswer="";
    private EditText promptField;
    private EditText cloudKey,cloudPrompt;
    private TextView cloudResult;
    private AlertDialog cloudReview;
    private CloudHttp cloudCall;
    private boolean foreground=false;
    private final Runnable ticker=new Runnable(){public void run(){if(timerLabel!=null)renderTimer();handler.postDelayed(this,1000);}};
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        prefs=getSharedPreferences("jarvis_local",MODE_PRIVATE);
        docs=loadArray("documents");records=loadArray("records");
        voiceLanguage="hi-IN".equals(prefs.getString("voice_language","en-IN"))?"hi-IN":"en-IN";
        voiceTone="Professional".equals(prefs.getString("voice_tone","Friendly"))?"Professional":"Friendly";
        try{Portable.Workflow saved=decode(prefs.getString("workflow_draft",""));workflowName=saved.name();draft.addAll(saved.steps());}catch(Exception ignored){}
        main=new LinearLayout(this);main.setOrientation(LinearLayout.VERTICAL);main.setBackgroundColor(BG);
        main.setOnApplyWindowInsetsListener((v,insets)->{var bars=insets.getInsets(WindowInsets.Type.systemBars());v.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;});
        setContentView(main);render("Home");
    }
    @Override protected void onResume(){super.onResume();foreground=true;handler.removeCallbacks(ticker);handler.post(ticker);}
    @Override protected void onPause(){foreground=false;clearCloud();handler.removeCallbacks(ticker);if(tts!=null)tts.stop();super.onPause();}
    private static JSONArray copy(JSONArray value){try{return new JSONArray(value.toString());}catch(JSONException e){throw new IllegalStateException(e);}}
    private JSONArray loadArray(String key){
        try{return new JSONArray(prefs.getString(key,"[]"));}catch(JSONException e){return new JSONArray();}
    }
    private boolean persist(String key,JSONArray data){return prefs.edit().putString(key,data.toString()).commit();}
    private int dp(float n){return (int)(n*getResources().getDisplayMetrics().density);}
    private GradientDrawable shape(int bg,int stroke){var d=new GradientDrawable();d.setColor(bg);d.setCornerRadius(dp(14));d.setStroke(dp(1),stroke);return d;}
    private LinearLayout col(){var l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);return l;}
    private TextView label(String s,int sp,int color,boolean bold){var v=new TextView(this);v.setText(s);v.setTextSize(sp);v.setTextColor(color);if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);v.setPadding(dp(5),dp(5),dp(5),dp(5));return v;}
    private void txt(LinearLayout parent,String text,int size,int color,boolean bold){parent.addView(label(text,size,color,bold));}
    private Button button(LinearLayout parent,String title,Runnable run){
        Button b=new Button(this);b.setText(title);b.setAllCaps(false);b.setTextColor(TEXT);b.setBackground(shape(CARD,0xFF2C526F));var p=new LinearLayout.LayoutParams(-1,-2);p.setMargins(dp(4),dp(5),dp(4),dp(5));parent.addView(b,p);b.setOnClickListener(v->safe(run));return b;
    }
    private EditText field(LinearLayout parent,String hint,String initial,boolean multi){
        EditText e=new EditText(this);e.setHint(hint);e.setHintTextColor(DIM);e.setTextColor(TEXT);e.setText(initial);e.setSingleLine(!multi);e.setPadding(dp(12),dp(10),dp(12),dp(10));e.setBackground(shape(CARD,0xFF2C526F));parent.addView(e,new LinearLayout.LayoutParams(-1,-2));return e;
    }
    private void safe(Runnable r){try{r.run();}catch(Exception e){error(e.getMessage()==null?"Unable to complete this action.":e.getMessage());}}
    private void error(String s){new AlertDialog.Builder(this).setTitle("JARVIS").setMessage(s).setPositiveButton("OK",null).show();}
    @Override protected void onDestroy(){clearCloud();if(tts!=null){tts.stop();tts.shutdown();}super.onDestroy();}
    private void render(String page){
        if(tab.equals("Cloud")&&!page.equals("Cloud")){clearCloud();cloudKey=null;cloudPrompt=null;cloudResult=null;}
        if(tab.equals("Voice")&&promptField!=null)voicePrompt=promptField.getText().toString();
        if(tts!=null&&!page.equals("Voice"))tts.stop();
        promptField=null;tab=page;timerLabel=null;main.removeAllViews();
        var head=col();head.setPadding(dp(12),dp(8),dp(12),dp(5));
        txt(head,"J A R V I S     //     MOBILE",20,CYAN,true);
        txt(head,"LOCAL MODE   ·   SOURCE v0.3",11,DIM,false);
        main.addView(head);
        HorizontalScrollView horizontal=new HorizontalScrollView(this);horizontal.setHorizontalScrollBarEnabled(false);
        LinearLayout nav=new LinearLayout(this);nav.setOrientation(LinearLayout.HORIZONTAL);horizontal.addView(nav);
        for(String item:List.of("Home","Knowledge","Organize","Workflow","Voice","Cloud")){
            Button b=new Button(this);b.setText(item);b.setAllCaps(false);b.setTextColor(item.equals(page)?CYAN:TEXT);b.setBackground(shape(CARD,0xFF2C526F));var lp=new LinearLayout.LayoutParams(-2,-2);lp.setMargins(dp(4),dp(3),dp(4),dp(3));nav.addView(b,lp);b.setOnClickListener(v->{captureDraft();render(item);});
        }
        main.addView(horizontal);
        ScrollView scroll=new ScrollView(this); panel=col();panel.setPadding(dp(12),dp(10),dp(12),dp(24));scroll.addView(panel);main.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        switch(page){case "Knowledge"->knowledge();case "Organize"->organize();case "Workflow"->workflows();case "Voice"->voice();case "Cloud"->cloud();default->home();}
    }
    private void home(){
        TextView orb=label("◉",84,CYAN,true);orb.setGravity(Gravity.CENTER);panel.addView(orb);
        txt(panel,"SYSTEM ONLINE",23,CYAN,true);txt(panel,"Your private local organizer. No automatic actions, remote access or device monitoring.",15,DIM,false);
        timerLabel=label("",24,TEXT,true);panel.addView(timerLabel);renderTimer();
        EditText seconds=field(panel,"Timer seconds (5–86400)","1500",false);
        button(panel,"Review timer",()->preview(Portable.validate("New timer",List.of(new Portable.Step("timer",seconds.getText().toString())))));
        if(prefs.getLong("timer_deadline",0)>0)button(panel,"Cancel timer",()->{if(!prefs.edit().remove("timer_deadline").commit())throw new IllegalStateException("Couldn't save.");render("Home");});
        txt(panel,"Timer updates while app is visible. Deadline survives process restart; no background notification or alarm.",13,DIM,false);
        button(panel,"Voice Studio",()->render("Voice"));button(panel,"Open Knowledge",()->render("Knowledge"));button(panel,"Open Organizer",()->render("Organize"));button(panel,"Open Workflow Builder",()->render("Workflow"));
    }
    private void renderTimer(){long deadline=prefs.getLong("timer_deadline",0);long n=Math.max(0,(deadline-System.currentTimeMillis()+999)/1000);
        timerLabel.setText(deadline==0?"Timer idle":n==0?"Timer complete":String.format(Locale.ROOT,"%02d:%02d:%02d",n/3600,n%3600/60,n%60));}
    private void cloud(){
        txt(panel,"Optional Cloud Answer",24,CYAN,true);
        txt(panel,"Manual, text-only Groq API. No automatic or background requests. Only your exact reviewed prompt goes to Groq; no local documents, notes, history, or device data are attached by JARVIS. Do not enter private information. Provider may charge or retain data under its own terms.",14,DIM,false);
        txt(panel,"Destination: "+CloudRequest.ENDPOINT+"\nModel: "+CloudRequest.MODEL,13,CYAN,false);
        cloudKey=field(panel,"Groq key (one request only)","",false);
        cloudKey.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        cloudKey.setSaveEnabled(false);cloudKey.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        cloudKey.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        cloudPrompt=field(panel,"Type a single non-sensitive question","",true);
        cloudPrompt.setSaveEnabled(false);cloudPrompt.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        cloudPrompt.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        button(panel,"Review exact request",()->reviewCloud());
        button(panel,"Disconnect / clear",()->{clearCloud();Toast.makeText(this,"Local cloud fields cleared. Already sent data cannot be recalled.",Toast.LENGTH_SHORT).show();});
        cloudResult=label("No cloud request sent.",15,TEXT,false);panel.addView(cloudResult);
        cloudResult.setSaveEnabled(false);
    }
    private void clearCloud(){
        if(cloudCall!=null){cloudCall.cancel();cloudCall=null;}
        if(cloudReview!=null){cloudReview.dismiss();cloudReview=null;}
        if(cloudKey!=null)cloudKey.getText().clear();
        if(cloudPrompt!=null)cloudPrompt.getText().clear();
        if(cloudResult!=null)cloudResult.setText("Cloud fields and result cleared.");
    }
    private void reviewCloud(){
        if(!foreground||!tab.equals("Cloud")||cloudCall!=null)throw new IllegalStateException("Finish or disconnect the active request first.");
        String exact=CloudRequest.prompt(cloudPrompt.getText().toString());
        android.text.Editable current=cloudKey.getText();char[] key=new char[current.length()];current.getChars(0,current.length(),key,0);
        try{CloudRequest.validateKey(key);}finally{CloudRequest.clear(key);}
        cloudReview=new AlertDialog.Builder(this).setTitle("Approve one cloud request?")
            .setMessage("POST "+CloudRequest.ENDPOINT+"\nModel: "+CloudRequest.MODEL+
                "\n\nExact text you will share (no additional local data):\n"+exact+
                "\n\nYour key is used only for authorization and cleared from the field. Groq may charge or retain this request. Cancel to stay local.")
            .setNegativeButton("Cancel",(d,b)->{if(cloudKey!=null)cloudKey.getText().clear();})
            .setPositiveButton("Send once",(d,b)->safe(()->sendCloud(exact))).create();
        cloudReview.setOnDismissListener(d->{cloudReview=null;if(cloudKey!=null)cloudKey.getText().clear();});
        cloudReview.show();
    }
    private void sendCloud(String exact){
        if(!foreground||!tab.equals("Cloud")||cloudCall!=null)return;
        if(!CloudRequest.prompt(cloudPrompt.getText().toString()).equals(exact))throw new IllegalStateException("Prompt changed. Review it again.");
        android.text.Editable editable=cloudKey.getText();
        char[] key=new char[editable.length()];editable.getChars(0,editable.length(),key,0);editable.clear();
        try{CloudRequest.validateKey(key);}catch(RuntimeException e){CloudRequest.clear(key);throw e;}
        CloudHttp call=new CloudHttp();cloudCall=call;cloudResult.setText("Sending one approved request…");
        handler.postDelayed(()->{
            if(cloudCall==call){call.cancel();cloudCall=null;if(foreground&&tab.equals("Cloud"))cloudResult.setText("Request timed out. Check provider usage; do not assume the request was unsent.");}
        },45_000);
        try{
            new Thread(()->{
                String display;
                try{
                    String raw=call.ask(exact,key);
                    JSONObject message=new JSONObject(raw).getJSONArray("choices").getJSONObject(0).getJSONObject("message");
                    if(!"assistant".equals(message.optString("role")))throw new IOException("Invalid answer.");
                    String answer=message.optString("content","");
                    if(answer.isBlank()||answer.length()>16_000)throw new IOException("Invalid answer.");
                    // Plain text display only. Never parse or execute model-proposed commands or tool calls.
                    display=answer;
                }catch(Exception e){display="Request failed, timed out, or returned an invalid answer. Check the key and provider account before trying again.";}
                finally{CloudRequest.clear(key);}
                final String output=display;
                runOnUiThread(()->{if(cloudCall!=call)return;cloudCall=null;if(foreground&&tab.equals("Cloud")&&!isFinishing()&&!isDestroyed())cloudResult.setText(output);});
            },"jarvis-approved-cloud").start();
        }catch(RuntimeException e){CloudRequest.clear(key);cloudCall=null;call.cancel();throw new IllegalStateException("Couldn't start request.");}
    }
    private void voice(){
        txt(panel,"Indian Voice Studio",24,CYAN,true);
        txt(panel,"Local guide only. Speaking is always initiated by you. The Android recognition provider may send audio online; offline preference does not guarantee offline processing.",14,DIM,false);
        button(panel,"Language: "+voiceLanguage,()->new AlertDialog.Builder(this).setTitle("Speech language").setItems(new String[]{"English (India)","Hindi (India)"},(d,i)->{
            voiceLanguage=i==0?"en-IN":"hi-IN";voiceName="";voiceAnswer="";prefs.edit().putString("voice_language",voiceLanguage).apply();render("Voice");}).show());
        button(panel,"Tone: "+voiceTone,()->new AlertDialog.Builder(this).setTitle("Response tone").setItems(new String[]{"Friendly","Professional"},(d,i)->{
            voiceTone=i==0?"Friendly":"Professional";voiceAnswer="";prefs.edit().putString("voice_tone",voiceTone).apply();render("Voice");}).show());
        button(panel,"Choose installed offline TTS voice",()->chooseVoice());
        txt(panel,voiceName.isEmpty()?"No device voice selected.":("Voice: "+voiceName),13,DIM,false);
        promptField=field(panel,"Type or dictate a local help prompt",voicePrompt,false);
        button(panel,"Dictate using Android speech",()->new AlertDialog.Builder(this).setTitle("Use system speech recognition?")
            .setMessage("The selected Android speech provider may process microphone audio online. JARVIS does not record audio itself. The returned transcript is only placed in the editable prompt; it will not execute anything.")
            .setNegativeButton("Cancel",null).setPositiveButton("Open speech UI",(d,b)->safe(()->{
                Intent i=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE,voiceLanguage);
                i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true);
                i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1);
                try{startActivityForResult(i,SPEAK_PROMPT);}catch(android.content.ActivityNotFoundException e){error("No system recognition activity is available. Type the prompt instead.");}
            })).show());
        button(panel,"Ask local guide",()->{voicePrompt=promptField.getText().toString();voiceAnswer=VoicePrompts.answer(voicePrompt,voiceLanguage,"Friendly".equals(voiceTone));render("Voice");});
        txt(panel,voiceAnswer.isEmpty()?"Ask about timer, knowledge, notes, or workflows.":voiceAnswer,17,TEXT,false);
        button(panel,"Read displayed answer aloud",()->speakAnswer());
        button(panel,"Stop speaking",()->{if(tts!=null)tts.stop();});
    }
    private void chooseVoice(){
        if(tts==null&&!ttsTried){
            ttsTried=true;
            tts=new TextToSpeech(this,status->handler.post(()->{
                if(isFinishing()||isDestroyed())return;
                ttsReady=status==TextToSpeech.SUCCESS;
                if(tab.equals("Voice")){if(ttsReady)chooseVoice();else error("Device text-to-speech is unavailable.");}
            }));
            return;
        }
        if(!ttsReady||tts==null){error("Device text-to-speech isn't ready. Reopen the app or install a device voice.");return;}
        Set<Voice> installed=tts.getVoices();
        List<Voice> choices=new ArrayList<>();
        if(installed!=null)for(Voice v:installed){
            if(!v.isNetworkConnectionRequired()&&(v.getFeatures()==null||!v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))&&v.getLocale().getLanguage().equals(Locale.forLanguageTag(voiceLanguage).getLanguage())&&"IN".equals(v.getLocale().getCountry()))choices.add(v);
        }
        choices.sort(Comparator.comparing(Voice::getName));
        if(choices.isEmpty()){error("No matching installed offline India voice. Install Hindi (India) or English (India) in Android TTS settings, then reopen JARVIS.");return;}
        String[] names=choices.stream().map(Voice::getName).toArray(String[]::new);
        new AlertDialog.Builder(this).setTitle("Choose device voice").setItems(names,(d,i)->safe(()->{
            if(tts.setVoice(choices.get(i))!=TextToSpeech.SUCCESS)throw new IllegalStateException("Couldn't select the device voice.");
            voiceName=choices.get(i).getName();render("Voice");
        })).show();
    }
    private void speakAnswer(){
        if(voiceAnswer.isEmpty()){error("Ask the local guide first.");return;}
        if(tts==null||!ttsReady||voiceName.isEmpty()){error("Choose an installed offline India voice first.");return;}
        Voice active=tts.getVoice();
        if(active==null||active.isNetworkConnectionRequired()||!active.getName().equals(voiceName)){error("Choose the device voice again.");return;}
        if(tts.speak(voiceAnswer,TextToSpeech.QUEUE_FLUSH,null,"local-guide")!=TextToSpeech.SUCCESS)error("Unable to speak using the selected voice.");
    }
    private void knowledge(){
        txt(panel,"Knowledge Base",24,CYAN,true);txt(panel,"Select UTF-8 TXT, MD, CSV or text-based PDF (Android 15+). Local search displays source excerpts and line/page citations. Scanned PDFs need OCR, not included. Optional cloud answers are separate and never attach the index.",14,DIM,false);
        button(panel,"Choose text document",()->openPicker("text/*",SELECT_DOC));
        if(Build.VERSION.SDK_INT>=35)button(panel,"Choose text-based PDF",()->{if(pdfBusy)throw new IllegalStateException("PDF import already running.");if(docs.length()>=30)throw new IllegalStateException("Maximum 30 documents.");openPicker("application/pdf",SELECT_PDF);});
        else txt(panel,"PDF text extraction requires Android 15 (API 35).",13,DIM,false);
        EditText query=field(panel,"Search your selected documents","",false);LinearLayout results=col();
        button(panel,"Search locally",()->{
            var source=new ArrayList<Portable.Document>();
            for(int i=0;i<docs.length();i++){JSONObject d=docs.optJSONObject(i);if(d!=null){JSONArray pages=d.optJSONArray("pages");if(pages==null)source.add(new Portable.Document(d.optString("name"),d.optString("text")));else for(int page=0;page<pages.length();page++)source.add(new Portable.Document(d.optString("name")+" · PDF page "+(page+1),pages.optString(page)));}}
            var hits=Portable.search(query.getText().toString(),source);results.removeAllViews();
            if(hits.isEmpty())txt(results,"No matching passages.",14,DIM,false);
            for(var h:hits){txt(results,h.name()+"  ·  line "+h.line(),14,CYAN,true);txt(results,h.excerpt(),15,TEXT,false);}
        });panel.addView(results);
        txt(panel,"Indexed documents",18,TEXT,true);
        for(int i=0;i<docs.length();i++){final int index=i;JSONObject d=docs.optJSONObject(i);if(d==null)continue;
            txt(panel,d.optString("name")+"  ·  "+(d.optJSONArray("pages")==null?d.optString("text").length()+" chars":d.optJSONArray("pages").length()+" PDF pages"),14,DIM,false);
            button(panel,"Remove index: "+d.optString("name"),()->new AlertDialog.Builder(this).setMessage("Remove this local index copy? Original file is untouched.").setNegativeButton("Cancel",null).setPositiveButton("Remove",(a,b)->safe(()->{
                JSONArray copy=copy(docs);copy.remove(index);if(!persist("documents",copy))throw new IllegalStateException("Couldn't save.");docs=copy;render("Knowledge");
            })).show());
        }
    }
    private void openPicker(String mime,int code){Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType(mime);i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,code);}
    private void organize(){
        txt(panel,"Personal Organizer",24,CYAN,true);txt(panel,"Notes, tasks and memories remain in app-private storage.",14,DIM,false);
        Spinner kind=new Spinner(this);String[] types={"note","todo","remember"};kind.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,types));panel.addView(kind);
        EditText value=field(panel,"Enter note, task or memory","",true);
        button(panel,"Review and save",()->preview(Portable.validate("New entry",List.of(new Portable.Step(types[kind.getSelectedItemPosition()],value.getText().toString())))));
        for(int i=0;i<records.length();i++){final int index=i;JSONObject r=records.optJSONObject(i);if(r==null)continue;
            txt(panel,r.optString("kind").toUpperCase(Locale.ROOT)+(r.optBoolean("done")?" · DONE":""),12,CYAN,true);txt(panel,r.optString("value"),15,TEXT,false);
            if(r.optString("kind").equals("todo"))button(panel,r.optBoolean("done")?"Reopen task":"Mark done",()->safe(()->{
                JSONArray copy=copy(records);JSONObject item=copy.optJSONObject(index);try{item.put("done",!item.optBoolean("done"));}catch(JSONException e){throw new IllegalStateException(e);}saveRecords(copy);render("Organize");
            }));
            button(panel,"Delete entry",()->new AlertDialog.Builder(this).setMessage("Delete this local entry?").setNegativeButton("Cancel",null).setPositiveButton("Delete",(a,b)->safe(()->{JSONArray copy=copy(records);copy.remove(index);saveRecords(copy);render("Organize");})).show());
        }
    }
    private void saveRecords(JSONArray copy){if(!persist("records",copy))throw new IllegalStateException("Couldn't save.");records=copy;}
    private EditText draftTitle;private final List<EditText> edits=new ArrayList<>();private final List<Spinner> kinds=new ArrayList<>();
    private static final String[] FLOW_KINDS={"note","todo","remember","timer"};
    private void captureDraft(){
        if(!tab.equals("Workflow")||draftTitle==null)return;
        workflowName=draftTitle.getText().toString();
        for(int i=0;i<draft.size()&&i<edits.size();i++)draft.set(i,new Portable.Step(FLOW_KINDS[kinds.get(i).getSelectedItemPosition()],edits.get(i).getText().toString()));
    }
    private void workflows(){
        txt(panel,"Workflow Builder",24,CYAN,true);txt(panel,"Portable v1 · Add, reorder and review exact local steps. No action runs before approval. One timer is active at a time.",14,DIM,false);
        draftTitle=field(panel,"Workflow name",workflowName,false);edits.clear();kinds.clear();
        for(int i=0;i<draft.size();i++){final int index=i;Portable.Step step=draft.get(i);
            txt(panel,"Step "+(i+1),16,CYAN,true);
            Spinner s=new Spinner(this);s.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,FLOW_KINDS));s.setSelection(Arrays.asList(FLOW_KINDS).indexOf(step.kind()));panel.addView(s);kinds.add(s);
            edits.add(field(panel,"Value (timer in seconds)",step.value(),true));
            if(i>0)button(panel,"Move step "+(i+1)+" up",()->{captureDraft();Collections.swap(draft,index,index-1);render("Workflow");});
            button(panel,"Remove step "+(i+1),()->{captureDraft();draft.remove(index);render("Workflow");});
        }
        button(panel,"Add step",()->{captureDraft();if(draft.size()==8)throw new IllegalStateException("Maximum eight steps.");draft.add(new Portable.Step("note",""));render("Workflow");});
        button(panel,"Save local workflow",()->{captureDraft();try{if(!prefs.edit().putString("workflow_draft",encode(Portable.validate(workflowName,draft))).commit())throw new IllegalStateException("Couldn't save.");Toast.makeText(this,"Workflow saved locally",Toast.LENGTH_SHORT).show();}catch(JSONException e){throw new IllegalStateException(e);}});
        button(panel,"Review exact workflow",()->{captureDraft();preview(Portable.validate(workflowName,draft));});
        button(panel,"Export workflow JSON",()->{captureDraft();exportSnapshot=Portable.validate(workflowName,draft);Intent x=new Intent(Intent.ACTION_CREATE_DOCUMENT);x.setType("application/json");x.addCategory(Intent.CATEGORY_OPENABLE);x.putExtra(Intent.EXTRA_TITLE,"jarvis-workflow.json");startActivityForResult(x,EXPORT_FLOW);});
        button(panel,"Import workflow JSON",()->{captureDraft();openPicker("application/json",IMPORT_FLOW);});
    }
    private void preview(Portable.Workflow input){
        Portable.Workflow w=Portable.validate(input.name(),input.steps());StringBuilder message=new StringBuilder(w.name()+"\n\n");int i=0;for(var s:w.steps())message.append(++i).append(". ").append(s.kind()).append(": ").append(s.value()).append("\n\n");
        message.append("Only these steps run. Any timer step replaces the previous timer, including one already active.");
        new AlertDialog.Builder(this).setTitle("Review exact steps").setMessage(message.toString()).setNegativeButton("Cancel",null).setPositiveButton("Approve & run",(d,b)->safe(()->execute(w))).show();
    }
    private void execute(Portable.Workflow snapshot) throws RuntimeException{
        Portable.Workflow validated=Portable.validate(snapshot.name(),snapshot.steps());
        try{
            JSONArray copy=new JSONArray(records.toString());long timer=prefs.getLong("timer_deadline",0);
            for(var s:validated.steps()){
                if(s.kind().equals("timer"))timer=System.currentTimeMillis()+1000L*Integer.parseInt(s.value());
                else {
                    if(copy.length()>=MAX_RECORDS)throw new IllegalStateException("Organizer full; delete some entries first.");
                    copy.put(new JSONObject().put("kind",s.kind()).put("value",s.value()).put("done",false));
                }
            }
            if(!prefs.edit().putString("records",copy.toString()).putLong("timer_deadline",timer).commit())throw new IllegalStateException("Couldn't save.");
            records=copy;Toast.makeText(this,"Approved steps completed",Toast.LENGTH_SHORT).show();render(tab);
        }catch(JSONException ex){throw new IllegalStateException("Unable to save workflow.",ex);}
    }
    private static PdfRenderer openPdf(File source)throws IOException{
        ParcelFileDescriptor fd=ParcelFileDescriptor.open(source,ParcelFileDescriptor.MODE_READ_ONLY);
        try{return new PdfRenderer(fd);}catch(IOException|RuntimeException e){fd.close();throw e;}
    }
    // Android 15 framework text extraction. Bounded, explicit selected-file import.
    private void pdfImport(Uri uri){
        if(Build.VERSION.SDK_INT<35||pdfBusy)return;
        pdfBusy=true;
        Toast.makeText(this,"Reading selected PDF locally…",Toast.LENGTH_SHORT).show();
        new Thread(()->{
            File temp=null;
            try{
                String name=Portable.checked(fileName(uri),160,false);
                temp=File.createTempFile("jarvis-selected-", ".pdf",getCacheDir());
                try(InputStream input=getContentResolver().openInputStream(uri);OutputStream output=new FileOutputStream(temp)){
                    if(input==null)throw new IOException("Unable to read selected PDF.");byte[] buf=new byte[8192];int n,total=0;
                    while((n=input.read(buf))!=-1){total+=n;if(total>2_000_000)throw new IOException("Choose a PDF smaller than 2 MB.");output.write(buf,0,n);}
                }
                JSONArray pages=new JSONArray();int chars=0;boolean hasText=false;
                try(PdfRenderer renderer=openPdf(temp)){
                    if(renderer.getPageCount()>60)throw new IOException("Choose a PDF with 60 pages or fewer.");
                    for(int index=0;index<renderer.getPageCount();index++){
                        StringBuilder text=new StringBuilder();
                        try(PdfRenderer.Page page=renderer.openPage(index)){
                            for(var content:page.getTextContents()){
                                String t=content.getText();
                                if(t==null)continue;chars+=t.codePointCount(0,t.length())+1;
                                if(chars>MAX_DOC_CHARS)throw new IOException("PDF text exceeds 160,000 characters.");
                                text.append(t).append('\n');
                            }
                        }
                        if(!text.toString().isBlank())hasText=true;
                        pages.put(text.toString());
                    }
                }
                if(!hasText)throw new IOException("No searchable text. Scanned PDF/OCR is unsupported.");
                JSONObject doc=new JSONObject().put("name",name).put("pages",pages);
                runOnUiThread(()->{pdfBusy=false;if(isFinishing()||isDestroyed())return;safe(()->{
                    if(docs.length()>=30)throw new IllegalStateException("Maximum 30 documents.");
                    JSONArray copy=copy(docs);copy.put(doc);if(!persist("documents",copy))throw new IllegalStateException("Couldn't save PDF index.");docs=copy;
                    if(tab.equals("Knowledge"))render("Knowledge");else Toast.makeText(this,"PDF indexed.",Toast.LENGTH_SHORT).show();
                });});
            }catch(Exception e){runOnUiThread(()->{pdfBusy=false;if(!isFinishing()&&!isDestroyed())error("PDF could not be indexed: "+(e instanceof IOException?e.getMessage():"encrypted, damaged, or unsupported PDF."));});}
            finally{if(temp!=null)temp.delete();}
        },"jarvis-pdf-import").start();
    }
    private String readSelected(Uri uri,int max) throws IOException {
        try(InputStream stream=getContentResolver().openInputStream(uri); ByteArrayOutputStream output=new ByteArrayOutputStream()){
            if(stream==null)throw new IOException("Unable to open selected file.");byte[] data=new byte[4096];int n,total=0;while((n=stream.read(data))!=-1){total+=n;if(total>max)throw new IOException("Selected file is too large.");output.write(data,0,n);}
            String value=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(output.toByteArray())).toString();
            return value.startsWith("\uFEFF")?value.substring(1):value;
        }
    }
    private String fileName(Uri uri){
        String name="selected.txt";try(Cursor cur=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){if(cur!=null&&cur.moveToFirst())name=cur.getString(0);}return name==null?"selected.txt":name;
    }
    private static void exactKeys(JSONObject o,String...keys)throws JSONException{
        Set<String> actual=new HashSet<>();o.keys().forEachRemaining(actual::add);
        if(!actual.equals(Set.of(keys)))throw new JSONException("Unexpected JSON fields.");
    }
    private static Portable.Workflow decode(String text)throws JSONException{
        JSONObject j=new JSONObject(text);exactKeys(j,"version","name","steps");
        if(!(j.get("version") instanceof Integer)||j.getInt("version")!=1||!(j.get("name") instanceof String))throw new JSONException("Unsupported workflow version.");
        JSONArray arr=j.getJSONArray("steps");if(arr.length()<1||arr.length()>8)throw new JSONException("Use 1–8 steps.");
        List<Portable.Step> steps=new ArrayList<>();for(int i=0;i<arr.length();i++){JSONObject s=arr.getJSONObject(i);exactKeys(s,"kind","value");if(!(s.get("kind") instanceof String)||!(s.get("value") instanceof String))throw new JSONException("Step requires strings.");steps.add(new Portable.Step(s.getString("kind"),s.getString("value")));}
        return Portable.validate(j.getString("name"),steps);
    }
    private static String encode(Portable.Workflow flow)throws JSONException{
        JSONArray steps=new JSONArray();for(var s:flow.steps())steps.put(new JSONObject().put("kind",s.kind()).put("value",s.value()));
        return new JSONObject().put("version",1).put("name",flow.name()).put("steps",steps).toString(2);
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(result!=RESULT_OK||data==null)return;
        if(request==SPEAK_PROMPT){
            List<String> words=data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if(words!=null&&!words.isEmpty()&&tab.equals("Voice")&&promptField!=null)safe(()->{
                voicePrompt=Portable.checked(words.get(0),300,false);promptField.setText(voicePrompt);voiceAnswer="";render("Voice");
            });
            return;
        }
        if(data.getData()==null)return;
        if(request==SELECT_PDF){pdfImport(data.getData());return;}
        Uri uri=data.getData();safe(()->{try{
            if(request==SELECT_DOC){
                if(docs.length()>=30)throw new IOException("Maximum 30 documents. Remove one first.");
                String name=Portable.checked(fileName(uri),160,false);String text=readSelected(uri,MAX_DOC_BYTES);
                if(!name.toLowerCase(Locale.ROOT).matches(".*\\.(txt|md|csv)$")||text.isBlank()||text.indexOf(0)>=0||text.codePointCount(0,text.length())>MAX_DOC_CHARS)throw new IOException("Choose a non-empty UTF-8 TXT, MD or CSV up to 160,000 characters.");
                JSONArray copy=new JSONArray(docs.toString());copy.put(new JSONObject().put("name",name).put("text",text));if(!persist("documents",copy))throw new IOException("Couldn't save index.");docs=copy;render("Knowledge");
            }else if(request==IMPORT_FLOW){Portable.Workflow w=decode(readSelected(uri,100_000));workflowName=w.name();draft.clear();draft.addAll(w.steps());render("Workflow");}
            else if(request==EXPORT_FLOW&&exportSnapshot!=null){try(OutputStream out=getContentResolver().openOutputStream(uri,"w")){if(out==null)throw new IOException("Unable to save selected destination.");out.write(encode(exportSnapshot).getBytes(StandardCharsets.UTF_8));}exportSnapshot=null;Toast.makeText(this,"Workflow exported",Toast.LENGTH_SHORT).show();}
        }catch(IOException|JSONException e){throw new IllegalStateException(e.getMessage(),e);}});
    }
}
