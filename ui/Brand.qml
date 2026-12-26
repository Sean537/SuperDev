import QtQuick
Rectangle {
    color: "#151b25"
    Row {
        anchors.centerIn: parent
        spacing: 8
        Text { text: "</>"; color: "#62e0bd"; font.bold: true; font.pixelSize: 18 }
        Text { text: "SUPER DEV"; color: "#e8f0fa"; font.letterSpacing: 2; font.bold: true; font.pixelSize: 15; anchors.verticalCenter: parent.verticalCenter }
    }
}
