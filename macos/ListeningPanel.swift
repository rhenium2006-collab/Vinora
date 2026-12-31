import SwiftUI

struct Timeline {
    var seconds: Double = 0
    var duration: Double = 0
    var generation: Int = 0
}

final class ListeningState: ObservableObject {
    @Published var preview: Double?
    @Published var timeline = Timeline()
    @Published var room = "classic"
    @Published var title = ""
    @Published var artist = ""
    @Published var cover: NSImage?
    @Published var playing = false
    @Published var volume = 0.85
    @Published var locked = false
    @Published var daily = true
    @Published var chinese = false
    var adjusting = false
}

private struct Finish {
    let top, base, light: Color
    let name: String
    init(_ room: String) {
        switch room {
        case "tape": (top,base,light,name) = (Color(red:0.26,green:0.36,blue:0.46),Color(red:0.08,green:0.14,blue:0.21),.orange,"T–80")
        case "vinyl": (top,base,light,name) = (Color(red:0.43,green:0.27,blue:0.18),Color(red:0.17,green:0.09,blue:0.06),Color(red:1,green:0.76,blue:0.43),"LP–33")
        case "radio": (top,base,light,name) = (Color(red:0.50,green:0.29,blue:0.14),Color(red:0.21,green:0.11,blue:0.07),Color(red:1,green:0.84,blue:0.52),"FM–88")
        case "cd": (top,base,light,name) = (.gray,Color(white:0.20),.mint,"CD–01")
        default: (top,base,light,name) = (Color(red:0.24,green:0.28,blue:0.37),Color(red:0.08,green:0.10,blue:0.14),.cyan,"FFT")
        }
    }
}

private struct DeckKey: ButtonStyle {
    let light: Color?
    func makeBody(configuration: Configuration) -> some View {
        let down = configuration.isPressed
        let cap = RoundedRectangle(cornerRadius: 5)
        configuration.label
            .foregroundColor(light == nil ? Color(white:0.93) : Color.black.opacity(0.82))
            .frame(maxWidth:.infinity).frame(height:35)
            .background(LinearGradient(colors:[light ?? Color(white:0.34),light?.opacity(0.74) ?? Color(white:0.15)],startPoint:.top,endPoint:.bottom),in:cap)
            .overlay(cap.strokeBorder(.white.opacity(down ? 0.08 : 0.22)))
            .overlay(cap.fill(.black.opacity(down ? 0.26 : 0)))
            .compositingGroup()
            .shadow(color:.black,radius:down ? 0 : 1,y:down ? 0 : 3)
            .offset(y:down ? 2 : -1).contentShape(Rectangle())
            .animation(.easeOut(duration:0.08), value:down)
    }
}

struct ListeningPanel: View {
    @ObservedObject var player: ListeningState
    let command: (String) -> Void
    let seek: (Double, Int) -> Void
    let volumeChanged: (Double) -> Void
    private var finish: Finish { Finish(player.room) }
    private var accent: Color { finish.light }
    private func tr(_ en: String, _ zh: String) -> String { player.chinese ? zh : en }

    private func key(_ icon:String,_ title:String,_ id:String) -> some View {
        Button { command(id) } label: {
            Image(systemName:icon).font(.system(size:15,weight:.bold))
        }.buttonStyle(DeckKey(light:id == "btn-play" ? accent : nil))
            .help(title).accessibilityLabel(title)
    }

    private var screen: some View {
        Button { command("open") } label: {
            HStack(spacing:12) {
                ZStack {
                    Circle().fill(AngularGradient(colors:[.black,.gray,.black,.gray,.black],center:.center))
                    Circle().fill(accent).frame(width:22,height:22)
                    Circle().fill(.black).frame(width:6,height:6)
                    if let cover = player.cover {
                        Image(nsImage:cover).resizable().scaledToFill().frame(width:56,height:56)
                    }
                }.frame(width:56,height:56).clipShape(RoundedRectangle(cornerRadius:5))
                VStack(alignment:.leading,spacing:5) {
                    Text(player.title.isEmpty ? tr("Open Vinora","打开 Vinora") : player.title)
                        .font(.system(size:14,weight:.semibold)).lineLimit(2)
                        .fixedSize(horizontal:false,vertical:true).multilineTextAlignment(.leading)
                    Text(player.artist.isEmpty ? "Vinora" : player.artist)
                        .font(.system(size:12)).foregroundColor(accent).lineLimit(1)
                }
                Spacer(minLength:0)
            }.frame(height:60).padding(11).contentShape(Rectangle())
                .background(LinearGradient(colors:[accent.opacity(0.14),.clear],startPoint:.topLeading,endPoint:.bottomTrailing))
                .background(Color(white:0.055))
                .clipShape(RoundedRectangle(cornerRadius:7))
                .overlay(RoundedRectangle(cornerRadius:7).strokeBorder(.black.opacity(0.85),lineWidth:2))
                .shadow(color:.white.opacity(0.29),radius:0.5,y:1)
        }.help(player.title.isEmpty ? "Vinora" : player.title)
    }

    private func stamp(_ seconds: Double) -> String {
        let n = Int(max(0,seconds))
        return String(format:"%d:%02d",n/60,n%60)
    }

    private var timeline: some View {
        let time = player.timeline
        let fraction = player.preview ?? (time.duration > 0 ? min(1,time.seconds/time.duration) : 0)
        return HStack(spacing:8) {
            Text(stamp(fraction*time.duration))
            GeometryReader { proxy in
                let width = max(1,proxy.size.width)
                ZStack(alignment:.leading) {
                    Capsule().fill(.black.opacity(0.6)).frame(height:5)
                    Capsule().fill(accent).frame(width:width*fraction,height:4)
                    Circle().fill(.white).frame(width:10,height:10).shadow(color:accent,radius:3)
                        .offset(x:(width-10)*fraction)
                }.frame(width:width,height:20,alignment:.leading).contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance:0)
                        .onChanged { player.preview = min(1,max(0,$0.location.x/width)) }
                        .onEnded { value in
                            seek(min(1,max(0,value.location.x/width)),time.generation)
                            player.preview = nil
                        })
                    .accessibilityElement()
                    .accessibilityLabel(tr("Playback position","播放进度"))
                    .accessibilityValue(stamp(fraction*time.duration))
                    .accessibilityAdjustableAction { direction in
                        let step = direction == .increment ? 5.0 : -5.0
                        seek(min(1,max(0,(time.seconds+step)/max(1,time.duration))),time.generation)
                    }
            }.frame(height:20)
            Text(stamp(time.duration))
        }.font(.system(size:11,weight:.medium,design:.monospaced))
            .disabled(time.duration<=0).opacity(time.duration>0 ? 1 : 0.5)
            .onChange(of:time.generation) { _ in player.preview=nil }
    }

    var body: some View {
        VStack(spacing:11) {
            HStack(spacing:7) {
                Text("VINORA").tracking(2).font(.system(size:13,weight:.heavy))
                Text(finish.name).foregroundColor(.white.opacity(0.65)).font(.system(size:11,design:.monospaced))
                Spacer()
                Circle().fill(player.playing ? accent : .gray).frame(width:7,height:7)
                    .shadow(color:player.playing ? accent : .clear,radius:4)
                    .accessibilityLabel(player.title.isEmpty ? tr("Ready","就绪") : player.playing ? tr("Playing","播放中") : tr("Paused","已暂停"))
            }.font(.system(size:11,weight:.medium)).shadow(color:.black,radius:1,y:1)
            screen
            timeline
            HStack(spacing:4) {
                key("backward.end.fill",tr("Previous","上一首"),"btn-prev")
                key(player.playing ? "pause.fill" : "play.fill",player.playing ? tr("Pause","暂停") : tr("Play","播放"),"btn-play")
                key("forward.end.fill",tr("Next","下一首"),"btn-next")
            }.padding(5).background(Color(white:0.055),in:RoundedRectangle(cornerRadius:8))
            Divider()
            HStack(spacing:10) {
                Button { command("mini") } label: {
                    Label(tr("Mini Player","迷你播放器"),systemImage:"pip")
                        .labelStyle(.iconOnly).font(.system(size:15,weight:.medium))
                        .frame(width:28,height:22).contentShape(Rectangle())
                }
                HStack(spacing:5) {
                    Image(systemName:player.volume == 0 ? "speaker.slash.fill" : "speaker.wave.2.fill").font(.system(size:11)).frame(width:17)
                    Slider(value:Binding(get:{player.volume},set:{player.volume=$0; volumeChanged($0)}),
                           in:0...1,onEditingChanged:{player.adjusting=$0})
                        .accessibilityLabel(tr("Volume","音量")).controlSize(.small).tint(accent)
                    Text("\(Int((player.volume*100).rounded()))%").font(.caption.monospacedDigit()).frame(width:31,alignment:.trailing)
                }
                Image(systemName:"waveform").foregroundColor(accent)
                Menu {
                    Button(tr("Check for Updates…","检查更新…")) { command("check") }
                    Button(tr("View Releases on GitHub","查看 GitHub 发布页")) { command("releases") }
                    Button(tr("About Vinora","关于 Vinora")) { command("about") }
                    Button(tr("Open Menu Bar Settings","打开菜单栏设置")) { command("menuSettings") }
                    Menu(tr("Preferences","偏好设置")) {
                        Toggle(tr("Check Daily","每天检查更新"),isOn:Binding(get:{player.daily},set:{_ in command("daily")}))
                        Toggle(tr("Lock Settings","锁定设置"),isOn:Binding(get:{player.locked},set:{_ in command("lock")}))
                    }
                    Divider()
                    Button(tr("Quit Vinora","退出 Vinora")) { command("quit") }
                        .keyboardShortcut("q", modifiers:.command)
                } label: {
                    Image(systemName:"ellipsis.circle").font(.system(size:16)).frame(width:24,height:22)
                }.menuStyle(.borderlessButton).menuIndicator(.hidden).fixedSize().help(tr("More","更多"))
            }
        }.buttonStyle(.plain).padding(15).frame(width:330).foregroundColor(.white)
            .background(Canvas { context, size in
                let wood = player.room == "vinyl" || player.room == "radio"
                let extent = wood ? size.width : size.height
                for i in stride(from: CGFloat.zero, to: extent, by: wood ? 4 : 3) {
                    let grain = wood ? CGRect(x:i,y:0,width:1,height:size.height)
                                     : CGRect(x:0,y:i,width:size.width,height:0.7)
                    context.fill(Path(grain),with:.color(.black.opacity(wood ? 0.13 : 0.09)))
                    context.fill(Path(grain.offsetBy(dx:wood ? 1 : 0,dy:wood ? 0 : 1)),with:.color(.white.opacity(0.045)))
                }
            }.allowsHitTesting(false))
            .background(LinearGradient(colors:[finish.top,finish.base],startPoint:.top,endPoint:.bottom))
            .background(.black).environment(\.colorScheme,.dark)
    }
}
