package com.satyam.jarvis;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** Platform independent logic. No file, network, or platform access. */
public final class Portable {
    private Portable() {}
    public static final Map<String,Integer> LIMITS = Map.of("note",8000,"todo",240,"remember",500,"timer",5);
    public record Step(String kind,String value) {}
    public record Workflow(String name,List<Step> steps) {
        public Workflow { steps = List.copyOf(steps); }
    }
    public record Document(String name,String text) {}
    public record Hit(String name,int line,String excerpt,int score) {}
    public static String checked(String s,int limit,boolean lines) {
        if(s==null || s.isBlank() || s.codePointCount(0,s.length())>limit)
            throw new IllegalArgumentException("Enter text up to "+limit+" characters.");
        s.codePoints().forEach(c->{
            int type=Character.getType(c);
            if(type==Character.SURROGATE || (type==Character.CONTROL && !(lines && (c==9||c==10||c==13))) ||
                (c>=0x202a && c<=0x202e) || (c>=0x2066 && c<=0x2069))
                throw new IllegalArgumentException("Unsupported control characters.");
        });
        return s.strip();
    }
    public static Workflow validate(String name,List<Step> steps) {
        name=checked(name,64,false);
        if(steps==null||steps.isEmpty()||steps.size()>8) throw new IllegalArgumentException("Add 1–8 steps.");
        List<Step> result=new ArrayList<>();
        for(Step s:steps){
            Integer limit=LIMITS.get(s.kind());
            if(limit==null) throw new IllegalArgumentException("Unsupported action.");
            String value=checked(s.value(),limit,s.kind().equals("note")||s.kind().equals("remember"));
            if(s.kind().equals("timer")&&(!value.matches("[0-9]{1,5}")||Integer.parseInt(value)<5||Integer.parseInt(value)>86400))
                throw new IllegalArgumentException("Timer: 5–86400 seconds.");
            result.add(new Step(s.kind(),value));
        }
        return new Workflow(name,result);
    }
    private static String norm(String s){return Normalizer.normalize(s,Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replace("ß","ss").replace("ς","σ");}
    private static List<String> terms(String input){
        String s=norm(input);
        List<String> out=new ArrayList<>(); StringBuilder b=new StringBuilder();
        s.codePoints().forEach(c->{int type=Character.getType(c); boolean marks=type==Character.NON_SPACING_MARK||type==Character.COMBINING_SPACING_MARK||type==Character.ENCLOSING_MARK;
            if(Character.isLetterOrDigit(c)||(b.length()>0&&marks)) b.appendCodePoint(c);
            else if(b.length()>0){out.add(b.toString());b.setLength(0);}
        });
        if(b.length()>0)out.add(b.toString());
        return out;
    }
    private static final Set<String> STOP=Set.of("what","is","the","a","an","of","in","and","to","on","me","tell","about","please","how","does","do","for","ka","ki","ke","hai","kya","batao","aur","mein");
    public static List<Hit> search(String query,List<Document> docs) {
        String q=checked(query,300,false); Set<String> tokens=new HashSet<>(terms(q)), useful=new HashSet<>(tokens);useful.removeAll(STOP);if(!useful.isEmpty())tokens=useful;
        if(tokens.isEmpty())throw new IllegalArgumentException("Enter words to search.");
        List<Hit> hits=new ArrayList<>();
        for(Document d:docs){
            String[] lines=d.text().split("\\R",-1);
            for(int i=0;i<lines.length;i++){
                String line=lines[i];int offset=0;
                while(offset<line.length()){
                    int end=line.offsetByCodePoints(offset,Math.min(700,line.codePointCount(offset,line.length())));
                    String excerpt=line.substring(offset,end);offset=end;
                    if(excerpt.isBlank())continue;
                    Map<String,Integer> counts=new HashMap<>();for(String t:terms(excerpt))counts.merge(t,1,Integer::sum);
                    int score=0;for(String t:tokens)if(counts.containsKey(t))score+=3+Math.min(counts.get(t),2);
                    if(score==0)continue;if(norm(excerpt).contains(norm(q)))score+=6;
                    hits.add(new Hit(d.name(),i+1,excerpt,score));
                }
            }
        }
        hits.sort(Comparator.comparingInt(Hit::score).reversed().thenComparing(h->norm(h.name())).thenComparingInt(Hit::line));
        return List.copyOf(hits.subList(0,Math.min(6,hits.size())));
    }
}
