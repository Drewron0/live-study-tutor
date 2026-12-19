using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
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
    static readonly Icon AppIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    readonly string secret = Guid.NewGuid().ToString("N");
    Process server;
    CoreWebView2Environment environment;
    string origin;
    Form material;
    int shareScreenIndex = -1;
    IntPtr shareWindow = IntPtr.Zero;

    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);

    sealed class ShareTarget {
        public string Label;
        public int ScreenIndex = -1;
        public IntPtr Window = IntPtr.Zero;
        public override string ToString() { return Label; }
    }

    bool PickShareTarget() {
        var items = new List<ShareTarget>();
        var screens = Screen.AllScreens;
        for (int i = 0; i < screens.Length; i++) {
            var b = screens[i].Bounds;
            items.Add(new ShareTarget { Label = string.Format("Layar {0} ({1}x{2})", i + 1, b.Width, b.Height), ScreenIndex = i });
        }
        IntPtr self = Handle;
        IntPtr matHandle = material != null ? material.Handle : IntPtr.Zero;
        EnumWindows((hWnd, lParam) => {
            if (hWnd == self || hWnd == matHandle || !IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
            int len = GetWindowTextLength(hWnd);
            if (len <= 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString().Trim();
            if (title.Length == 0 || title == "Program Manager") return true;
            RECT r;
            if (!GetWindowRect(hWnd, out r) || r.Right - r.Left < 80 || r.Bottom - r.Top < 80) return true;
            items.Add(new ShareTarget { Label = "Jendela: " + title, Window = hWnd });
            return true;
        }, IntPtr.Zero);

        using (var dlg = new Form {
            Text = "Bagikan layar ke Live Tutor",
            BackColor = Color.FromArgb(17, 24, 34),
            ForeColor = Color.FromArgb(232, 228, 218),
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false,
            StartPosition = FormStartPosition.CenterParent
        }) {
            if (AppIcon != null) dlg.Icon = AppIcon;
            ApplyDarkTitleBar(dlg);
            dlg.ClientSize = ScaleSize(dlg, 420, 340);

            var list = new ListBox {
                Dock = DockStyle.Fill,
                BackColor = Color.FromArgb(30, 35, 45),
                ForeColor = Color.FromArgb(232, 228, 218),
                BorderStyle = BorderStyle.FixedSingle,
                IntegralHeight = false
            };
            foreach (var it in items) list.Items.Add(it);
            if (list.Items.Count > 0) list.SelectedIndex = 0;

            var pad = new Panel { Dock = DockStyle.Fill, Padding = new Padding(14, 14, 14, 8) };
            pad.Controls.Add(list);

            var bar = new FlowLayoutPanel {
                Dock = DockStyle.Bottom,
                FlowDirection = FlowDirection.RightToLeft,
                Padding = new Padding(14, 6, 14, 14),
                AutoSize = true
            };
            var ok = new Button {
                Text = "Bagikan",
                DialogResult = DialogResult.OK,
                BackColor = Color.FromArgb(233, 196, 106),
                ForeColor = Color.FromArgb(22, 26, 34),
                FlatStyle = FlatStyle.Flat,
                AutoSize = true,
                Padding = new Padding(10, 4, 10, 4)
            };
            ok.FlatAppearance.BorderSize = 0;
            var cancel = new Button {
                Text = "Batal",
                DialogResult = DialogResult.Cancel,
                BackColor = Color.FromArgb(30, 35, 45),
                ForeColor = Color.FromArgb(232, 228, 218),
                FlatStyle = FlatStyle.Flat,
                AutoSize = true,
                Padding = new Padding(10, 4, 10, 4)
            };
            cancel.FlatAppearance.BorderColor = Color.FromArgb(42, 48, 60);
            list.DoubleClick += delegate { if (list.SelectedItem != null) { dlg.DialogResult = DialogResult.OK; dlg.Close(); } };
            bar.Controls.Add(ok);
            bar.Controls.Add(cancel);
            dlg.Controls.Add(pad);
            dlg.Controls.Add(bar);
            dlg.AcceptButton = ok;
            dlg.CancelButton = cancel;

            if (dlg.ShowDialog(this) != DialogResult.OK || list.SelectedItem == null) return false;
            var chosen = (ShareTarget)list.SelectedItem;
            shareScreenIndex = chosen.ScreenIndex;
            shareWindow = chosen.Window;
            return true;
        }
    }

    byte[] CaptureTargetJpeg(out bool gone) {
        gone = false;
        Bitmap bmp = null;
        try {
            if (shareScreenIndex >= 0) {
                var screens = Screen.AllScreens;
                if (shareScreenIndex >= screens.Length) { gone = true; return null; }
                var b = screens[shareScreenIndex].Bounds;
                bmp = new Bitmap(b.Width, b.Height, PixelFormat.Format32bppArgb);
                using (var g = Graphics.FromImage(bmp)) g.CopyFromScreen(b.Location, Point.Empty, b.Size);
            } else if (shareWindow != IntPtr.Zero) {
                if (!IsWindow(shareWindow)) { gone = true; return null; }
                RECT r;
                if (!GetWindowRect(shareWindow, out r)) { gone = true; return null; }
                int w = Math.Max(1, r.Right - r.Left), h = Math.Max(1, r.Bottom - r.Top);
                bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
                using (var g = Graphics.FromImage(bmp)) {
                    IntPtr hdc = g.GetHdc();
                    bool ok = PrintWindow(shareWindow, hdc, 2);
                    g.ReleaseHdc(hdc);
                    if (!ok) g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, h));
                }
            } else {
                gone = true;
                return null;
            }
            using (var ms = new MemoryStream()) {
                bmp.Save(ms, ImageFormat.Jpeg);
                return ms.ToArray();
            }
        } finally {
            if (bmp != null) bmp.Dispose();
        }
    }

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
        BackColor = Color.FromArgb(17,24,34);
        Shown += async delegate {
            try {
                var start = new ProcessStartInfo(Path.Combine(Root,"runtime","node.exe"), "server/main.mjs");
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
                server = new Process {StartInfo=start, EnableRaisingEvents=true};
                server.OutputDataReceived += (s,e) => {
                    int port;
                    if (e.Data != null && e.Data.StartsWith("READY ") && int.TryParse(e.Data.Substring(6), out port)) ready.TrySetResult(port);
                };
                server.Exited += delegate { ready.TrySetException(new Exception("Server lokal berhenti.")); };
                server.Start();
                server.BeginOutputReadLine();
                if (await Task.WhenAny(ready.Task, Task.Delay(20000)) != ready.Task) throw new Exception("Server lokal belum siap.");
                origin = "http://127.0.0.1:" + await ready.Task;
                environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Data,"WebView"));
                await LoadView(this, true);
            } catch (Exception e) {
                if (!IsDisposed) { MessageBox.Show("Gagal membuka Live Tutor. Pastikan Microsoft Edge WebView2 Runtime terpasang.\n" + e.Message); Close(); }
            }
        };
        FormClosed += delegate { if (server != null && !server.HasExited) server.StandardInput.Close(); };
    }
    async Task LoadView(Form form, bool main) {
        var view = new WebView2 { Dock = DockStyle.Fill };
        form.Controls.Add(view);
        await view.EnsureCoreWebView2Async(environment);
        var core = view.CoreWebView2;
        string page = origin + (main ? "/?desktop" : "/?material");
        core.NavigationStarting += (s,e) => { if (e.Uri != page) e.Cancel = true; };
        core.NewWindowRequested += (s,e) => {
            e.Handled = true;
            Uri uri;
            if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) && uri.Scheme == "https")
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute=true });
        };
        if (main) {
            core.AddWebResourceRequestedFilter(origin + "/api/*", CoreWebView2WebResourceContext.All);
            core.AddWebResourceRequestedFilter(origin + "/__desktop_frame.jpg*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (s,e) => {
                if (e.Request.Uri.StartsWith(origin + "/api/", StringComparison.Ordinal)) {
                    e.Request.Headers.SetHeader("X-Live-Tutor",secret);
                    return;
                }
                if (e.Request.Uri.StartsWith(origin + "/__desktop_frame.jpg", StringComparison.Ordinal)) {
                    bool gone;
                    var bytes = CaptureTargetJpeg(out gone);
                    if (gone || bytes == null) {
                        e.Response = environment.CreateWebResourceResponse(new MemoryStream(), 410, "Gone", "Cache-Control: no-store");
                    } else {
                        e.Response = environment.CreateWebResourceResponse(new MemoryStream(bytes), 200, "OK", "Content-Type: image/jpeg\r\nCache-Control: no-store");
                    }
                }
            };
            core.WebMessageReceived += async (s,e) => {
                if (e.Source != page) return;
                var command = e.TryGetWebMessageAsString();
                if (command == "pick-screen") {
                    core.PostWebMessageAsString(PickShareTarget() ? "screen-picked" : "screen-cancelled");
                    return;
                }
                if (command == "stop-screen") {
                    shareScreenIndex = -1;
                    shareWindow = IntPtr.Zero;
                    return;
                }
                if (command == "close-material" && material != null) material.Close();
                if (command != "material") return;
                if (material != null) { material.Show(); material.Activate(); return; }
                material = new Form {Text="Materi - Live Tutor", BackColor=Color.FromArgb(17,24,34)};
                if (AppIcon != null) material.Icon = AppIcon;
                ApplyDarkTitleBar(material);
                material.ClientSize = ScaleSize(material, 680, 540);
                material.MinimumSize = ScaleSize(material, 340, 280);
                material.FormClosed += delegate { material=null; };
                material.Show();
                try { await LoadView(material,false); }
                catch (Exception ex) { if (material != null) material.Close(); MessageBox.Show(ex.Message); }
            };
        }
        core.Navigate(page);
    }
}
