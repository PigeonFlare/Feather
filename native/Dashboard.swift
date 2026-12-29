import AppKit

private struct Reading {
    let at = ProcessInfo.processInfo.systemUptime
    let samples: [Int32:FeatherProcess]
    let mib: Double
    init?() {
        var buffer = [FeatherProcess](repeating: FeatherProcess(), count: 2048)
        let n = featherProcesses(&buffer, Int32(buffer.count))
        guard n > 0 else { return nil }
        samples = Dictionary(buffer.prefix(Int(n)).map { ($0.pid,$0) }, uniquingKeysWith: { _,last in last })
        mib = Double(samples.values.reduce(UInt64(0)) { $0 + $1.footprint }) / 1048576
    }
    func cpu(since then: Reading) -> Double {
        let ns = samples.values.reduce(UInt64(0)) { sum,x in
            guard let prev = then.samples[x.pid], prev.started == x.started, x.cpu >= prev.cpu else { return sum }
            return sum + x.cpu - prev.cpu
        }
        return Double(ns)/1e7/max(at-then.at,0.001)
    }
}

final class Dashboard: NSView {
    private let setup: Install
    private let modes = ["auto","balanced","boost","paused"]
    private let profile = NSSegmentedControl(labels:["Automatic","Balanced","Boost","Pause"],trackingMode:.selectOne,target:nil,action:nil)
    private let detail = NSTextField(wrappingLabelWithString:"")
    private let live = NSTextField(labelWithString:"")
    private let report = NSTextField(wrappingLabelWithString:"")
    private let sample = NSButton(title:"Measure for 15s",target:nil,action:nil)
    private let analyze=NSButton(title:"Analyze profile…",target:nil,action:nil)
    private var timer: Timer?
    private var previous: (Double,Double)?
    private var last: Reading?
    private var readings:[(Double,Double)]=[]
    private var modeURL: URL { setup.root.appendingPathComponent("mode") }
    private let teal = NSColor(srgbRed: 18/255, green: 97/255, blue: 79/255, alpha: 1)

    init(frame: NSRect, setup: Install, target: NSObject, settings: Selector) {
        self.setup=setup
        super.init(frame:frame)
        func label(_ label: NSTextField,_ x:CGFloat,_ y:CGFloat,_ width:CGFloat,_ height:CGFloat,_ size:CGFloat,_ bold:Bool=false) {
            label.frame=NSRect(x:x,y:y,width:width,height:height)
            label.font=NSFont.systemFont(ofSize:size,weight:bold ? .semibold : .regular)
            label.textColor=bold ? teal : .labelColor
            addSubview(label)
        }
        label(NSTextField(labelWithString:"FEATHER     /     CHROME"),30,422,330,22,12,true)
        label(NSTextField(labelWithString:"Desktop control"),30,375,340,46,30,true)
        let button=NSButton(title:"Setup…",target:target,action:settings)
        button.frame=NSRect(x:390,y:390,width:112,height:33)
        addSubview(button)
        profile.frame=NSRect(x:28,y:334,width:465,height:36)
        profile.controlSize = .large
        profile.target=self
        profile.action=#selector(save)
        let stored=(try? String(contentsOf:modeURL,encoding:.utf8)) ?? "auto"
        profile.selectedSegment=modes.firstIndex(of:stored) ?? 0
        profile.isEnabled=setup.present
        addSubview(profile)
        label(detail,32,253,460,74,14)
        let sep=NSBox(frame:NSRect(x:32,y:244,width:458,height:1))
        sep.boxType = .separator
        addSubview(sep)
        label(NSTextField(labelWithString:"GOOGLE CHROME    /    ALL PROFILES"),32,204,450,22,12,true)
        label(live,32,158,450,40,23,true)
        label(report,32,77,450,78,14)
        sample.frame=NSRect(x:25,y:28,width:173,height:38)
        sample.controlSize = .large
        sample.target=self
        sample.action=#selector(measure)
        addSubview(sample)
        analyze.frame=NSRect(x:207,y:28,width:174,height:38)
        analyze.controlSize = .large
        analyze.target=self
        analyze.action=#selector(loadProfile)
        addSubview(analyze)
        label(NSTextField(labelWithString:"Local only"),400,36,97,20,13)
        explain()
        clear()
    }
    required init?(coder: NSCoder) { fatalError() }
    private func explain(){
        let descriptions=[
            "Boost when macOS reports memory pressure, Low Power Mode or elevated thermal load. Otherwise use Balanced.",
            "Wait for three rapid reading-column width changes before optimizing eligible offscreen text.",
            "React to the first column width change. This can help busy layouts, but can add work on quiet pages.",
            "Stop Feather’s page changes in linked Chrome profiles. Site permissions and settings are preserved."
        ]
        detail.stringValue=setup.present ? descriptions[profile.selectedSegment]+"\nEnable Desktop control in Feather’s extension settings." :
            "Measure Chrome directly, even without an extension. To control approved sites, choose Setup and link the extension."
    }
    @objc private func save(){
        do {
            try setup.saveMode(modes[profile.selectedSegment])
            explain()
        } catch {
            profile.selectedSegment=modes.firstIndex(of:(try? String(contentsOf:modeURL,encoding:.utf8)) ?? "auto") ?? 0
            NSAlert(error:error).runModal()
        }
    }
    @objc private func loadProfile(){
        let picker=NSOpenPanel()
        picker.message="Select an uncompressed Chrome Performance trace or .cpuprofile, up to 32 MiB. Feather looks for extension scripts locally and keeps no copy."
        picker.canChooseDirectories=false
        picker.allowsMultipleSelection=false
        guard picker.runModal() == .OK, let file=picker.url else {return}
        analyze.isEnabled=false
        sample.isEnabled=false
        DispatchQueue.global(qos:.userInitiated).async { [self] in
            let message=ProfileSummary(file:file)?.message
            DispatchQueue.main.async { [weak self] in
                guard let view=self,view.window != nil else {return}
                view.analyze.isEnabled=true
                view.sample.isEnabled=true
                let alert=NSAlert()
                alert.messageText="Extension CPU samples"
                alert.informativeText=message ?? "No usable samples. Choose an uncompressed Chrome .cpuprofile or Performance JSON file up to 32 MiB with JavaScript sampling enabled."
                alert.runModal()
            }
        }
    }
    private func clear(){
        let now=Reading()
        live.stringValue=now.map{String(format:"%.0f MiB   ·   %d processes",$0.mib,$0.samples.count)} ?? "Chrome not detected"
        report.stringValue="Compare the same task twice. Readings include all accessible Chrome processes. CPU uses one core as 100%. Memory is the summed physical footprint."
    }
    func stop(){
        timer?.invalidate()
        timer=nil
        analyze.isEnabled=true
        sample.title="Measure for 15s"
        profile.isEnabled=setup.present
        last=nil
    }
    @objc private func measure(){
        if timer != nil { stop();clear();return }
        guard let initial=Reading() else { clear();return }
        last=initial
        readings=[]
        profile.isEnabled=false
        analyze.isEnabled=false
        sample.title="Cancel"
        report.stringValue="Measuring for 15 seconds. Switch to Chrome and perform the task."
        let timer=Timer(timeInterval:1,repeats:true){[weak self] _ in self?.tick()}
        timer.tolerance=0.08
        RunLoop.main.add(timer,forMode:.common)
        self.timer=timer
    }
    private func tick(){
        guard let was=last,let now=Reading() else {stop();clear();return}
        let cpu=now.cpu(since:was)
        readings.append((cpu,now.mib))
        last=now
        live.stringValue=String(format:"%.1f%% CPU   ·   %.0f MiB   ·   %d s",cpu,now.mib,15-readings.count)
        if readings.count==15 {
            stop()
            let mean=readings.reduce((0.0,0.0)){($0.0+$1.0/15,$0.1+$1.1/15)}
            live.stringValue=String(format:"%.1f%% CPU   ·   %.0f MiB",mean.0,mean.1)
            let system=ProcessInfo.processInfo
            let memory=Double(system.physicalMemory)/1048576
            if system.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue || system.isLowPowerModeEnabled {
                report.stringValue="Power or heat constraint detected. Try Automatic on linked sites. Repeat after conditions stabilize."
            } else if mean.1>memory*0.25 {
                report.stringValue="Chrome uses over a quarter of installed RAM. Check Memory footprint in Chrome’s Task Manager before closing anything."
            } else if mean.0>80 {
                report.stringValue="High CPU during this task. Analyze a Performance trace to check extension activity, then compare the same task."
            } else {
                report.stringValue="15-second average. Repeat the same task with one setting changed to compare CPU and memory."
            }
            if let old=previous {
                report.stringValue += String(format:"\nChange since previous run: %+.1f CPU points, %+.0f MiB.",mean.0-old.0,mean.1-old.1)
            } else {report.stringValue+=" Repeat the same task to compare."}
            previous=mean
        }
    }
}
