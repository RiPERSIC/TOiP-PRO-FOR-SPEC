// Run with the x86 Windows Script Host matching the installed x86 1C COM connector.
// Uses the installed native configuration extension, not an external-file trust bypass.
try {
    var connector = new ActiveXObject("V83.COMConnector");
    var connection = connector.Connect('File="' + WScript.Arguments(0) + '";');
    var processor;
    if (WScript.Arguments.length > 3) {
        // Standard external-file approval is still enforced by 1C.
        processor = connection.ExternalDataProcessors.Create(WScript.Arguments(3), false);
    } else {
        processor = connection.DataProcessors.TOIR_Integration.Create();
    }
    var report = processor["\u0421\u0430\u043c\u043e\u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0430"]();
    if (WScript.Arguments.length > 1) saveUtf8(WScript.Arguments(1), report);
    WScript.Echo(report);
    if (WScript.Arguments.length > 2 && (WScript.Arguments(2) === "--exchange" || WScript.Arguments(2) === "--full-exchange")) {
        // Private stdin carries base64 UTF-8 values, never process arguments or logs.
        var address = readPrivateLine(), email = readPrivateLine(), password = readPrivateLine();
        var settings = processor["\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438\u041f\u043e\u0423\u043c\u043e\u043b\u0447\u0430\u043d\u0438\u044e"]();
        var result = processor["\u0412\u044b\u043f\u043e\u043b\u043d\u0438\u0442\u044c\u041e\u0431\u043c\u0435\u043d"](address, email, password, settings, WScript.Arguments(2) !== "--full-exchange");
        password = "";
        saveUtf8(WScript.Arguments(1) + ".exchange.txt", result);
        saveUtf8(WScript.Arguments(1) + ".events.json", processor["\u041f\u0440\u043e\u0441\u043c\u043e\u0442\u0440\u0414\u0430\u043d\u043d\u044b\u0445"]("events"));
        WScript.Echo(result);
    }
} catch (error) {
    WScript.Echo(error.description || error.message);
    WScript.Quit(1);
}

function saveUtf8(path, text) {
    var stream = new ActiveXObject("ADODB.Stream");
    stream.Type = 2; stream.Charset = "utf-8"; stream.Open();
    stream.WriteText(text); stream.SaveToFile(path, 2); stream.Close();
}
function readPrivateLine() {
    var node = new ActiveXObject("Msxml2.DOMDocument.6.0").createElement("value");
    node.dataType = "bin.base64"; node.text = WScript.StdIn.ReadLine();
    var stream = new ActiveXObject("ADODB.Stream");
    stream.Type = 1; stream.Open(); stream.Write(node.nodeTypedValue);
    stream.Position = 0; stream.Type = 2; stream.Charset = "utf-8";
    var value = stream.ReadText(); stream.Close(); return value;
}
