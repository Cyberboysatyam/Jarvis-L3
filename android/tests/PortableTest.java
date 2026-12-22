import com.satyam.jarvis.Portable;
import java.util.List;
public class PortableTest {
    static void check(boolean b){if(!b)throw new AssertionError();}
    static void rejects(Runnable r){try{r.run();throw new AssertionError("should reject");}catch(IllegalArgumentException ok){}}
    public static void main(String[] args){
        var source=new Portable.Document("study.txt","intro\nPython lists preserve order.\nOther");
        check(Portable.search("python list",List.of(source)).get(0).line()==2);
        check(Portable.search("सूची",List.of(new Portable.Document("Hindi","प्रोग्रामिंग में सूची"))).size()==1);
        check(Portable.search("astronomy",List.of(source)).isEmpty());
        var d=new Portable.Document("long","a".repeat(700)+" hello");
        check(Portable.search("hello",List.of(d)).get(0).excerpt().equals(" hello"));
        var workflow=Portable.validate("Study",List.of(new Portable.Step("todo","read"),new Portable.Step("timer","5")));
        check(workflow.steps().size()==2);check(workflow.steps().get(0).value().equals("read"));
        for(String k:List.of("shell","send","camera","upload","app")) rejects(()->Portable.validate("test",List.of(new Portable.Step(k,"test"))));
        rejects(()->Portable.validate("test",List.of(new Portable.Step("timer","86401"))));
        rejects(()->Portable.validate("test",List.of(new Portable.Step("timer","0"))));
        rejects(()->Portable.validate("test",List.of(new Portable.Step("note","a\u202eb"))));
        rejects(()->Portable.validate("",List.of(new Portable.Step("note","x"))));
        rejects(()->Portable.validate("test",List.of()));
        System.out.println("Portable tests passed: 16 checks");
    }
}
