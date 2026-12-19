using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class Tutor : Form {
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Live Study Tutor");
    static readonly string KeyFile = Path.Combine(Data, "gemini.bin");
    static readonly Icon AppIcon = LoadAppIcon();
    static readonly HttpClient Http = new HttpClient();
    const string AppHost = "live-tutor.local";
    const string Origin = "https://" + AppHost;
    readonly string secret = Guid.NewGuid().ToString("N");
    Process server;
    CoreWebView2Environment environment;
    string apiOrigin;
    Form material;

    static Icon LoadAppIcon() {
        try {
            var s = typeof(Tutor).Assembly.GetManifestResourceStream("app.ico");
            if (s != null) return new Icon(s);
        } catch {}
        return Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    }

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    static void ApplyDarkTitleBar(Form f) {
        Action apply = () => {
            try {
                int dark = 1;
                DwmSetWindowAttribute(f.Handle, 20, ref dark, sizeof(int));
                int caption = 0x00221811;
                DwmSetWindowAttribute(f.Handle, 35, ref caption, sizeof(int));
                int text = 0x00dae4e8;
                DwmSetWindowAttribute(f.Handle, 36, ref text, sizeof(int));
            } catch {}
        };
        if (f.IsHandleCreated) apply();
        f.HandleCreated += delegate { apply(); };
    }

    static Size ScaleSize(Control c, int width, int height) {
        using (var g = c.CreateGraphics()) {
            float sx = g.DpiX / 96f, sy = g.DpiY / 96f;
            return new Size((int)Math.Round(width * sx), (int)Math.Round(height * sy));
        }
    }

    [STAThread] static int Main(string[] args) {
        try { if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) SetProcessDPIAware(); }
        catch { try { SetProcessDPIAware(); } catch {} }
        Directory.CreateDirectory(Data);
        if (args.Length == 1 && args[0] == "--save-key") {
            try {
                var encrypted = ProtectedData.Protect(Encoding.UTF8.GetBytes(Console.In.ReadToEnd()), null, DataProtectionScope.CurrentUser);
                var temp = Path.Combine(Data, Guid.NewGuid().ToString("N") + ".tmp");
                File.WriteAllBytes(temp, encrypted);
                if (File.Exists(KeyFile)) File.Replace(temp, KeyFile, null); else File.Move(temp, KeyFile);
                return 0;
            } catch { return 1; }
        }
        Application.EnableVisualStyles();
        Application.Run(new Tutor());
        return 0;
    }

    Tutor() {
        Text = "Live Tutor";
        if (AppIcon != null) Icon = AppIcon;
        ApplyDarkTitleBar(this);
        ClientSize = ScaleSize(this, 392, 460);
        MinimumSize = ScaleSize(this, 340, 330);
        BackColor = Color.FromArgb(17, 24, 34);
        Shown += async delegate {
            try {
                var start = new ProcessStartInfo(Path.Combine(Root, "runtime", "node.exe"), "server/main.mjs");
                start.WorkingDirectory = Root;
                start.UseShellExecute = false;
                start.CreateNoWindow = true;
                start.RedirectStandardInput = start.RedirectStandardOutput = true;
                start.EnvironmentVariables["API_PORT"] = "0";
                start.EnvironmentVariables["LIVE_TUTOR_DESKTOP_SECRET"] = secret;
                start.EnvironmentVariables.Remove("GEMINI_API_KEY");
                if (File.Exists(KeyFile)) {
                    try { start.EnvironmentVariables["GEMINI_API_KEY"] = Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(KeyFile), null, DataProtectionScope.CurrentUser)); }
                    catch (CryptographicException) { /* Offer setup again after a profile migration. */ }
                }
                var ready = new TaskCompletionSource<int>();
                server = new Process { StartInfo = start, EnableRaisingEvents = true };
                server.OutputDataReceived += (s, e) => {
                    int port;
                    if (e.Data != null && e.Data.StartsWith("READY ") && int.TryParse(e.Data.Substring(6), out port)) ready.TrySetResult(port);
                };
                server.Exited += delegate { ready.TrySetException(new Exception("Server lokal berhenti.")); };
                server.Start();
                server.BeginOutputReadLine();
                if (await Task.WhenAny(ready.Task, Task.Delay(20000)) != ready.Task) throw new Exception("Server lokal belum siap.");
                apiOrigin = "http://127.0.0.1:" + await ready.Task;
                environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data, "WebView"));
                await LoadView(this, true);
            } catch (Exception e) {
                if (!IsDisposed) { MessageBox.Show("Gagal membuka Live Tutor. Pastikan Microsoft Edge WebView2 Runtime terpasang.\n" + e.Message); Close(); }
            }
        };
        FormClosed += delegate { if (server != null && !server.HasExited) server.StandardInput.Close(); };
    }

    async Task ProxyApi(CoreWebView2WebResourceRequestedEventArgs e) {
        var deferral = e.GetDeferral();
        try {
            var pathAndQuery = e.Request.Uri.Substring(Origin.Length);
            var req = new HttpRequestMessage(new HttpMethod(e.Request.Method), apiOrigin + pathAndQuery);
            req.Headers.Add("X-Live-Tutor", secret);
            if (e.Request.Content != null) {
                var body = new MemoryStream();
                e.Request.Content.CopyTo(body);
                body.Position = 0;
                req.Content = new StreamContent(body);
                foreach (var h in e.Request.Headers) {
                    if (string.Equals(h.Key, "Content-Type", StringComparison.OrdinalIgnoreCase))
                        req.Content.Headers.TryAddWithoutValidation(h.Key, h.Value);
                }
            }
            var res = await Http.SendAsync(req);
            var ms = new MemoryStream();
            await res.Content.CopyToAsync(ms);
            ms.Position = 0;
            var headers = new StringBuilder("Cache-Control: no-store\r\n");
            if (res.Content.Headers.ContentType != null)
                headers.Append("Content-Type: ").Append(res.Content.Headers.ContentType.ToString()).Append("\r\n");
            e.Response = environment.CreateWebResourceResponse(ms, (int)res.StatusCode, res.ReasonPhrase ?? "OK", headers.ToString());
        } catch {
            e.Response = environment.CreateWebResourceResponse(new MemoryStream(), 502, "Bad Gateway", "Cache-Control: no-store");
        } finally {
            deferral.Complete();
        }
    }

    async Task LoadView(Form form, bool main) {
        var view = new WebView2 { Dock = DockStyle.Fill };
        form.Controls.Add(view);
        await view.EnsureCoreWebView2Async(environment);
        var core = view.CoreWebView2;
        core.SetVirtualHostNameToFolderMapping(AppHost, Path.Combine(Root, "dist"), CoreWebView2HostResourceAccessKind.Allow);
        string page = Origin + (main ? "/index.html?desktop" : "/index.html?material");
        core.NavigationStarting += (s, e) => { if (e.Uri != page) e.Cancel = true; };
        core.NewWindowRequested += (s, e) => {
            e.Handled = true;
            Uri uri;
            if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) && uri.Scheme == "https")
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        };
        if (main) {
            core.PermissionRequested += (s, e) => {
                if (e.PermissionKind == CoreWebView2PermissionKind.Microphone && e.Uri.StartsWith(Origin + "/", StringComparison.Ordinal))
                    e.State = CoreWebView2PermissionState.Allow;
            };
            core.AddWebResourceRequestedFilter(Origin + "/api/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += async (s, e) => {
                if (e.Request.Uri.StartsWith(Origin + "/api/", StringComparison.Ordinal))
                    await ProxyApi(e);
            };
            core.WebMessageReceived += async (s, e) => {
                if (e.Source != page) return;
                var command = e.TryGetWebMessageAsString();
                if (command == "close-material" && material != null) material.Close();
                if (command != "material") return;
                if (material != null) { material.Show(); material.Activate(); return; }
                material = new Form { Text = "Materi - Live Tutor", BackColor = Color.FromArgb(17, 24, 34) };
                if (AppIcon != null) material.Icon = AppIcon;
                ApplyDarkTitleBar(material);
                material.ClientSize = ScaleSize(material, 680, 540);
                material.MinimumSize = ScaleSize(material, 340, 280);
                material.FormClosed += delegate { material = null; };
                material.Show();
                try { await LoadView(material, false); }
                catch (Exception ex) { if (material != null) material.Close(); MessageBox.Show(ex.Message); }
            };
        }
        core.Navigate(page);
    }
}
