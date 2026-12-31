// Lanzador de Claude Portable. Abre src/lanzador.ps1 y garantiza la limpieza de la sesion
// aunque se cierre la ventana con la X. Tambien hace de "navegador" para el inicio de sesion.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

[assembly: AssemblyTitle("Claude Portable")]
[assembly: AssemblyVersion("1.0.0.0")]

static class ClaudePortable
{
    delegate bool Manejador(uint evento);
    [DllImport("kernel32.dll")]
    static extern bool SetConsoleCtrlHandler(Manejador m, bool agregar);

    static readonly string Base = AppDomain.CurrentDomain.BaseDirectory;
    static Manejador manejador; // referencia viva: evita que el recolector la elimine

    static int Main(string[] args)
    {
        if (Environment.GetEnvironmentVariable("CLAUDE_PORTABLE_ACTIVO") == "1" && args.Length > 0
            && (args[0].StartsWith("https://") || args[0].StartsWith("http://")))
            return AbrirEnlace(args[0]);

        string ps1 = Path.Combine(Base, @"app\lanzador.ps1");
        if (!File.Exists(ps1))
        {
            Console.WriteLine("Falta app\\lanzador.ps1. Copia al pendrive la carpeta completa.");
            Console.ReadKey(true);
            return 1;
        }

        bool primero;
        using (new Mutex(true, "ClaudePortable", out primero))
        {
            if (!primero)
            {
                Console.WriteLine("Claude Portable ya esta abierto en este equipo.");
                Thread.Sleep(3000);
                return 1;
            }
            manejador = delegate(uint evento)
            {
                if (evento >= 2) { LimpiezaRapida(); return false; } // cerrar ventana, sesion o equipo
                return true; // Ctrl+C lo atiende Claude
            };
            SetConsoleCtrlHandler(manejador, true);

            string ps = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
                @"WindowsPowerShell\v1.0\powershell.exe");
            string argumentos = "-NoLogo -NoProfile -ExecutionPolicy Bypass -File \"" + ps1 + "\"";
            if (args.Length > 0) argumentos += " -Carpeta \"" + args[0].TrimEnd('\\') + "\\.\"";
            ProcessStartInfo info = new ProcessStartInfo(ps, argumentos);
            info.UseShellExecute = false;
            int codigo;
            using (Process p = Process.Start(info)) { p.WaitForExit(); codigo = p.ExitCode; }
            LimpiezaRapida();
            return codigo;
        }
    }

    // Edge en ventana InPrivate: la sesion de claude.ai no queda en el navegador del equipo.
    static int AbrirEnlace(string url)
    {
        ProcessStartInfo info = new ProcessStartInfo("msedge.exe", "--inprivate \"" + url.Replace("\"", "%22") + "\"");
        info.UseShellExecute = true;
        try { Process.Start(info); return 0; }
        catch { return 1; } // sin Edge: queda en pantalla el enlace para abrirlo a mano
    }

    // Windows da unos 5 segundos al cerrar la ventana: primero termina Claude, despues borra.
    static void LimpiezaRapida()
    {
        string claude = Path.Combine(Base, @"app\claude.exe");
        foreach (Process p in Process.GetProcessesByName("claude"))
        {
            try
            {
                if (string.Equals(p.MainModule.FileName, claude, StringComparison.OrdinalIgnoreCase))
                { p.Kill(); p.WaitForExit(1000); }
            }
            catch { }
        }
        string config = Path.Combine(Base, @"datos\config");
        Borrar(Path.Combine(config, ".credentials.json"));
        Borrar(Path.Combine(config, ".claude.json"));
        try { Directory.Delete(Path.Combine(config, "backups"), true); } catch { }
    }

    static void Borrar(string archivo)
    {
        for (int i = 0; i < 5 && File.Exists(archivo); i++)
        {
            try { File.Delete(archivo); } catch { Thread.Sleep(100); }
        }
    }
}
