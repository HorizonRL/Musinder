// Musinder.exe: starts the bundled Node without a console window.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("Musinder")]
[assembly: AssemblyProduct("Musinder")]
[assembly: AssemblyVersion("VERSION.0")]

static class Launcher
{
    [STAThread]
    static void Main()
    {
        string here = AppDomain.CurrentDomain.BaseDirectory;
        string node = Path.Combine(here, @"runtime\node.exe");
        string main = Path.Combine(here, @"app\desktop\main.ts");
        if (!File.Exists(node) || !File.Exists(main))
        {
            MessageBox.Show("Some of Musinder's files are missing.\n\nIf you opened it from inside a zip file, extract the whole zip to a folder first.", "Musinder");
            return;
        }
        try
        {
            var start = new ProcessStartInfo(node, "\"" + main + "\"") { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = here };
            // The portable version keeps its data next to itself.
            if (File.Exists(Path.Combine(here, "portable.txt")) && Environment.GetEnvironmentVariable("MUSINDER_HOME") == null)
                start.EnvironmentVariables["MUSINDER_HOME"] = Path.Combine(here, "data");
            Process.Start(start);
        }
        catch (Exception e)
        {
            MessageBox.Show("Musinder could not start.\n\n" + e.Message, "Musinder");
        }
    }
}
