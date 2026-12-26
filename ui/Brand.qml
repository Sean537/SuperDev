import QtQuick
Rectangle {
    color: "transparent"
    Row {
        anchors.centerIn: parent
        spacing: 9
        Rectangle {
            width: 27; height: 27; radius: 7; color: "#2672ed"
            Text { anchors.centerIn: parent; text: "</>"; color: "white"; font.bold: true; font.pixelSize: 14 }
        }
        Text { text: "Super Dev"; color: "#5397ff"; font.weight: Font.DemiBold; font.pixelSize: 17; anchors.verticalCenter: parent.verticalCenter }
    }
}
