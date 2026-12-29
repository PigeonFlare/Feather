import Foundation

// Offline analysis of an explicitly selected CPU profile or Performance trace.
// Keep extension IDs and self sample counts only. No URLs in the results.
struct ProfileSummary {
    typealias Item = [String:Any]
    var total = 0
    var hits: [String:Int] = [:]
    static let limit = 32 * 1024 * 1024

    init?(file:URL) {
        guard (try? file.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true,
              let input=try? FileHandle(forReadingFrom:file) else {return nil}
        defer { try? input.close() }
        guard let data=try? input.read(upToCount: Self.limit+1),data.count<=Self.limit,
              let root=try? JSONSerialization.jsonObject(with:data) else {return nil}
        var scripts = [String:[Int:String]]()
        func consume(_ profile:Item, _ key:String) {
            for entry in profile["nodes"] as? [Item] ?? [] {
                guard let id=entry["id"] as? Int,let frame=entry["callFrame"] as? Item,
                      let url=frame["url"] as? String,url.hasPrefix("chrome-extension://"),
                      let host=URL(string:url)?.host,host.utf8.count==32,
                      host.utf8.allSatisfy({97...112 ~= $0}) else {continue}
                scripts[key,default:[:]][id]=host
            }
            for sample in profile["samples"] as? [Int] ?? [] {
                total+=1
                if let ext=scripts[key]?[sample]{hits[ext,default:0]+=1}
            }
        }
        let object=root as? Item
        if let profile=object,profile["nodes"] != nil {
            consume(profile,"single")
        } else if let events=(object?["traceEvents"] as? [Item]) ?? (root as? [Item]) {
            for entry in events where entry["name"] as? String == "ProfileChunk" {
                guard let args=entry["args"] as? Item, let data=args["data"] as? Item,
                      let profile=data["cpuProfile"] as? Item,let pid=entry["pid"] as? Int,
                      let id=entry["id"] as? String else {continue}
                consume(profile,"\(pid)/\(id)")
            }
        }
        if total==0{return nil}
    }

    var message:String {
        let top=hits.sorted{ $0.value == $1.value ? $0.key < $1.key : $0.value > $1.value }.prefix(4)
        if top.isEmpty{return "No directly attributed extension samples among \(total) samples. Some scripts have no visible source."}
        let entries=top.map { id,count in
            let label = id=="alkjknbhelnfomokompjbddfhbhiljdb" ? "Feather" : id
            return label+"\n"+String(format:"%.1f%% of samples (%d of %d)",100*Double(count)/Double(total),count,total)
        }
        return entries.joined(separator:"\n\n")+"\n\nThese are direct sample shares, including idle time. Match IDs in chrome://extensions with Developer mode on. Try one optional extension off and repeat the task before deciding. No settings changed."
    }
}

#if FEATHER_PROFILE_TEST
@main struct CheckProfile {
    static func main(){
        guard let summary=ProfileSummary(file:URL(fileURLWithPath:CommandLine.arguments[1])) else {exit(2)}
        print(summary.message)
    }
}
#endif
