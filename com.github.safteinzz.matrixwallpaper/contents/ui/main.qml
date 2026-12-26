import QtQuick
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root

    property int    fontSize:    root.configuration.fontSize    || 16
    property int    speed:       root.configuration.speed       || 30
    property int    colorMode:   root.configuration.colorMode   || 0
    property string color:       root.configuration.singleColor || "#00FF41"
    property int    paletteIndex:root.configuration.paletteIndex|| 0
    property int    jitter:      root.configuration.jitter      || 0
    property int    fadeSpeed:   root.configuration.fadeSpeed   || 5
    // percent per tick for each line, and `??` because 0 turns one off
    property real   glitchChance:root.configuration.glitchChance?? 0.5
    property real   vanishChance:root.configuration.vanishChance?? 0.2
    property real   fastChance:  root.configuration.fastChance  ?? 0.05

    property var palettes: [
        ["#00FF41","#00cc33","#00ff88","#00ffcc","#33ff00","#00ee55"],
        ["#ff00ff","#00ffff","#ff0066","#ffcc00","#6600ff","#00ccff"],
        ["#ff00ff","#00ffcc","#cc00ff","#ffcc33","#33ccff","#ccff00"]
    ]
    readonly property var dropColors: colorMode === 0 ? [color, color, color, color, color, color]
                                                      : palettes[paletteIndex]

    readonly property string chars: "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜｦﾝ!@#$%^&*()"

    // rain.frag has the same number as `SPEED_STEPS`
    readonly property int speedSteps: 128
    readonly property int rows: Math.ceil(height / fontSize) + 1

    // what is left on screen when the shader cannot load
    Rectangle {
        anchors.fill: parent
        color: "#050805"
    }

    // every glyph drawn once into a texture, which the shader then picks cells from
    Grid {
        id: glyphAtlas

        // room around each glyph, so one drawn 2px larger never reaches into the next cell
        readonly property int cell: Math.ceil(root.fontSize * 1.3)

        columns: 16
        visible: false
        layer.enabled: true
        layer.smooth: true

        Repeater {
            model: root.chars.length

            Text {
                width: glyphAtlas.cell
                height: glyphAtlas.cell
                text: root.chars[index]
                color: "white"
                font.family: "monospace"
                font.pixelSize: root.fontSize
                horizontalAlignment: Text.AlignHCenter
                verticalAlignment: Text.AlignVCenter
            }
        }
    }

    ShaderEffect {
        id: rain
        anchors.fill: parent
        fragmentShader: Qt.resolvedUrl("rain.frag.qsb")

        property var atlas: glyphAtlas
        property size size: Qt.size(width, height)
        property real fontSize: root.fontSize
        property real rows: root.rows
        // a random start, so no two runs open on the same picture
        property real tick: Math.floor(Math.random() * 8192)
        property real epoch: Math.floor(Math.random() * 512)
        property real fade: root.fadeSpeed / 100
        property real glitch: root.glitchChance / 100
        property real jitter: root.jitter / 100
        property real glyphCount: root.chars.length
        property real fast: root.fastChance / 100
        property real vanish: root.vanishChance / 100
        property size atlasGrid: Qt.size(glyphAtlas.columns, Math.ceil(root.chars.length / glyphAtlas.columns))
        property real atlasFill: root.fontSize / glyphAtlas.cell
        property color c0: root.dropColors[0]
        property color c1: root.dropColors[1]
        property color c2: root.dropColors[2]
        property color c3: root.dropColors[3]
        property color c4: root.dropColors[4]
        property color c5: root.dropColors[5]
    }

    Timer {
        interval: Math.max(20, 2000 / root.speed)
        running: true
        repeat: true
        onTriggered: {
            if (rain.tick + 1 < root.speedSteps * root.rows) {
                rain.tick += 1
            } else {
                rain.tick = 0
                rain.epoch = (rain.epoch + 1) % 512
            }
        }
    }
}
