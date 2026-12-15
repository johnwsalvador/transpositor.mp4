package br.com.transpositor

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.WindowManager
import android.Manifest
import android.content.pm.PackageManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class MainActivity : Activity() {

    lateinit var biblioteca: Biblioteca
        private set
    lateinit var motor: Motor
        private set
    lateinit var atualizador: Atualizador
        private set
    lateinit var previa: Previa
        private set
    private lateinit var web: WebView

    @Volatile
    var motorYoutubePronto = false
        private set

    @Volatile
    private var linkCompartilhado: String? = null

    private val pedidoArquivo = 4201
    private val pedidoPacote = 4202
    private val pedidoMicrofone = 4203
    private val pedidoVoz = 4204
    val pastaRecebidos: File by lazy { File(filesDir, "recebidos").apply { mkdirs() } }

    @Volatile
    private var vozPendente: JSONObject? = null
    private var permissaoPendente: PermissionRequest? = null
    val pastaCifras: File by lazy { File(filesDir, "cifras").apply { mkdirs() } }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        biblioteca = Biblioteca(this)
        atualizador = Atualizador(this)
        previa = Previa(this) { msg -> enviar("previa", JSONObject().put("ok", false).put("mensagem", msg)) }
        motor = Motor(this) { tocando ->
            runOnUiThread {
                if (tocando) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }

        val carregador = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/biblioteca/", WebViewAssetLoader.InternalStoragePathHandler(this, biblioteca.raiz))
            .addPathHandler("/cifras-dados/", WebViewAssetLoader.InternalStoragePathHandler(this, pastaCifras))
            .addPathHandler("/recebidos/", WebViewAssetLoader.InternalStoragePathHandler(this, pastaRecebidos))
            .build()

        web = WebView(this).apply {
            setBackgroundColor(0xFF05060D.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    carregador.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url
                    if (url.host == "appassets.androidplatform.net") return false
                    startActivity(Intent(Intent.ACTION_VIEW, url)) // links externos abrem fora do app
                    return true
                }
            }
            // microfone para o afinador da aba Cifras
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        if (!request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                            request.deny(); return@runOnUiThread
                        }
                        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                            request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                        } else {
                            permissaoPendente = request
                            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), pedidoMicrofone)
                        }
                    }
                }
            }
            addJavascriptInterface(Ponte(this@MainActivity), "Nativo")
        }
        setContentView(web)
        lerLinkCompartilhado(intent)
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")

        // Prepara o yt-dlp e o FFmpeg embutidos e tenta atualizar o yt-dlp (o YouTube muda com frequência)
        Thread {
            try {
                YoutubeDL.getInstance().init(applicationContext)
                FFmpeg.getInstance().init(applicationContext)
                motorYoutubePronto = true
                enviar("motor", JSONObject().put("pronto", true))
            } catch (e: Exception) {
                enviar("motor", JSONObject().put("pronto", false).put("mensagem", e.message ?: "falha ao iniciar"))
            }
            if (motorYoutubePronto) atualizarYoutube(false)
        }.start()
    }

    fun atualizarYoutube(avisar: Boolean) {
        Thread {
            try {
                val status = YoutubeDL.getInstance().updateYoutubeDL(applicationContext)
                if (avisar) enviar("aviso", JSONObject().put("mensagem",
                    if (status?.name == "DONE") "Motor do YouTube atualizado." else "O motor do YouTube já está na versão mais nova."))
            } catch (e: Exception) {
                if (avisar) enviar("aviso", JSONObject().put("mensagem", "Sem internet para atualizar o motor do YouTube agora."))
            }
        }.start()
    }

    /** Envia um evento para a interface: window.aoNativo(evento, dados) */
    fun enviar(evento: String, dados: JSONObject) {
        val js = "window.aoNativo && window.aoNativo(${JSONObject.quote(evento)}, $dados)"
        runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(js, null) }
    }

    // ------------------------------------------------------------ link compartilhado pelo app do YouTube
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        lerLinkCompartilhado(intent)
        linkCompartilhado?.let { enviar("link", JSONObject().put("url", it)) }
        cifraCompartilhada?.let { enviar("link-cifra", JSONObject().put("url", it)); cifraCompartilhada = null }
    }

    private fun lerLinkCompartilhado(intent: Intent?) {
        if (intent == null) return
        // voz do convidado do dueto (arquivo enviado pelo WhatsApp → "Compartilhar"/"Abrir com" Altar FX)
        val arquivo: Uri? = when (intent.action) {
            Intent.ACTION_SEND -> anexo(intent)
            Intent.ACTION_VIEW -> intent.data
            else -> null
        }
        if (arquivo != null) { Thread { receberVoz(arquivo) }.start(); return }
        if (intent.action != Intent.ACTION_SEND) return
        val texto = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
        linkCompartilhado = Regex("https?://\\S*(youtube\\.com|youtu\\.be)\\S*").find(texto)?.value
        // link de página de cifra (Cifra Club etc.) compartilhado do navegador: vai para o importador de cifras
        if (linkCompartilhado == null) Regex("https?://\\S+").find(texto)?.value?.let { cifraCompartilhada = it }
    }

    fun consumirLinkCompartilhado(): String? = linkCompartilhado.also { linkCompartilhado = null }

    @Volatile
    private var cifraCompartilhada: String? = null
    fun consumirCifraCompartilhada(): String = (cifraCompartilhada ?: "").also { cifraCompartilhada = null }

    fun lerAreaTransferencia(): String {
        val cm = getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager
        val clip = cm.primaryClip ?: return ""
        if (clip.itemCount == 0) return ""
        return clip.getItemAt(0).coerceToText(this)?.toString() ?: ""
    }

    // ------------------------------------------------------------ dueto: voz gravada no celular do convidado
    private fun receberVoz(uri: Uri) {
        try {
            var nome = try { nomeDe(uri) } catch (e: Exception) { "" }
            if (nome.isBlank()) nome = uri.lastPathSegment?.substringAfterLast('/') ?: "voz"
            val limpo = nome.replace(Regex("[^\\p{L}\\p{N}._ -]"), "").take(80).ifBlank { "voz.webm" }
            // guarda só as 20 mais recentes
            pastaRecebidos.listFiles()?.sortedByDescending { it.lastModified() }?.drop(20)?.forEach { it.delete() }
            val destino = File(pastaRecebidos, "${System.currentTimeMillis()}-$limpo")
            contentResolver.openInputStream(uri)?.use { ent -> destino.outputStream().use { ent.copyTo(it) } }
                ?: throw IllegalStateException("não consegui abrir o arquivo")
            if (destino.length() < 1000) { destino.delete(); throw IllegalStateException("arquivo vazio") }
            val dados = JSONObject().put("url", "/recebidos/" + Uri.encode(destino.name)).put("nome", nome)
                .put("arquivo", destino.name).put("tamanho", destino.length())
            vozPendente = dados
            enviar("voz-recebida", dados)
        } catch (e: Exception) {
            enviar("aviso", JSONObject().put("mensagem", "Não consegui receber a voz: ${e.message}"))
        }
    }

    @Suppress("DEPRECATION")
    private fun anexo(intent: Intent): Uri? =
        if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        else intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri

    fun consumirVozRecebida(): String = (vozPendente?.toString() ?: "").also { vozPendente = null }

    fun escolherVozDueto() {
        runOnUiThread {
            val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("audio/*", "video/webm", "video/mp4", "application/ogg", "application/octet-stream"))
            }
            @Suppress("DEPRECATION")
            startActivityForResult(i, pedidoVoz)
        }
    }

    /** Convite do dueto: abre o "Enviar para…" (WhatsApp) com o texto e o link. */
    fun compartilharTexto(texto: String) {
        runOnUiThread {
            val envio = Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, texto) }
            startActivity(Intent.createChooser(envio, "Enviar convite"))
        }
    }

    // ------------------------------------------------------------ arquivos
    private fun tipoMime(f: File) = when (f.extension.lowercase()) {
        "mp4", "mkv", "webm" -> "video/mp4"
        "mp3" -> "audio/mpeg"
        else -> "audio/mp4"
    }

    private fun nomeAmigavel(id: String, f: File): String {
        val titulo = biblioteca.lerInfo(id)?.optString("titulo") ?: "musica"
        val limpo = titulo.replace(Regex("[^\\p{L}\\p{N} ._-]"), "").trim().take(60).ifEmpty { "musica" }
        return "$limpo.${f.extension}"
    }

    fun compartilhar(id: String) {
        val f = biblioteca.midia(id) ?: return
        runOnUiThread {
            val uri = FileProvider.getUriForFile(this, "br.com.transpositor.arquivos", f)
            val envio = Intent(Intent.ACTION_SEND).apply {
                type = tipoMime(f)
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_TITLE, nomeAmigavel(id, f))
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(envio, "Enviar música"))
        }
    }

    /** Abre o "Enviar para…" do Android com um arquivo da pasta de envio (gravações do karaokê). */
    fun compartilharArquivo(f: File, mime: String) {
        runOnUiThread {
            val uri = FileProvider.getUriForFile(this, "br.com.transpositor.arquivos", f)
            val envio = Intent(Intent.ACTION_SEND).apply {
                type = mime
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_TITLE, f.name)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(envio, "Enviar gravação"))
        }
    }

    fun salvarEmDownloads(id: String): String {
        val f = biblioteca.midia(id) ?: return "Arquivo não encontrado."
        if (Build.VERSION.SDK_INT < 29) return "No seu Android, use o botão Enviar e escolha onde salvar."
        return try {
            val nome = nomeAmigavel(id, f)
            val valores = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, nome)
                put(MediaStore.Downloads.MIME_TYPE, tipoMime(f))
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Altar FX")
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, valores)
                ?: return "Não foi possível salvar."
            contentResolver.openOutputStream(uri)?.use { saida -> f.inputStream().use { it.copyTo(saida) } }
            "Salvo em Downloads/Altar FX/$nome"
        } catch (e: Exception) {
            "Não foi possível salvar: ${e.message}"
        }
    }

    /** Abre o seletor de arquivos para trazer um áudio/vídeo do celular (ex.: playback separado no PC). */
    fun escolherArquivo() {
        runOnUiThread {
            val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("audio/*", "video/*"))
            }
            @Suppress("DEPRECATION")
            startActivityForResult(i, pedidoArquivo)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != pedidoMicrofone) return
        val req = permissaoPendente ?: return
        permissaoPendente = null
        if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED)
            req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
        else req.deny()
    }

    /** Baixa o pacote de cifras guardado no GitHub (protegido por senha). */
    fun baixarPacoteGithub() {
        Thread {
            try {
                val url = "https://raw.githubusercontent.com/johnwsalvador/transpositor.mp4/main/dados/cifras.pacote"
                val con = (java.net.URL(url).openConnection() as java.net.HttpURLConnection).apply {
                    connectTimeout = 15000; readTimeout = 60000; instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "AltarFX-Android")
                }
                if (con.responseCode != 200) throw IllegalStateException("GitHub respondeu ${con.responseCode}")
                val total = con.contentLengthLong
                val tmp = File(pastaCifras.parentFile, "cifras-baixando.tmp")
                var lido = 0L
                var ultimo = -1
                con.inputStream.use { ent ->
                    tmp.outputStream().use { saida ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = ent.read(buf)
                            if (n < 0) break
                            saida.write(buf, 0, n)
                            lido += n
                            val p = if (total > 0) (lido * 100 / total).toInt() else -1
                            if (p != ultimo) { ultimo = p; enviar("pacote-progresso", JSONObject().put("progresso", p).put("mb", lido / 1_000_000.0)) }
                        }
                    }
                }
                con.disconnect()
                if (lido < 64) throw IllegalStateException("arquivo vazio")
                pastaCifras.listFiles()?.forEach { it.delete() }
                if (!tmp.renameTo(File(pastaCifras, "cifras.pacote"))) throw IllegalStateException("não consegui gravar o arquivo")
                enviar("pacote-cifras", JSONObject().put("ok", true).put("origem", "github"))
            } catch (e: Exception) {
                enviar("pacote-cifras", JSONObject().put("ok", false).put("mensagem", "Não foi possível baixar as cifras (sem internet?): ${e.message}"))
            }
        }.start()
    }

    /** Seletor para o cifras.pacote (ou as partes cifras.pacote.1, .2…) gerado no PC. */
    fun escolherPacoteCifras() {
        runOnUiThread {
            val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            }
            @Suppress("DEPRECATION")
            startActivityForResult(i, pedidoPacote)
        }
    }

    private fun nomeDe(uri: Uri): String {
        var nome = ""
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) nome = c.getString(0) ?: ""
        }
        return nome
    }

    private fun importarPacote(uris: List<Uri>) {
        try {
            val arquivos = uris.map { it to nomeDe(it) }.sortedBy { it.second }
            pastaCifras.listFiles()?.forEach { it.delete() }
            if (arquivos.size == 1) {
                contentResolver.openInputStream(arquivos[0].first)?.use { ent ->
                    File(pastaCifras, "cifras.pacote").outputStream().use { ent.copyTo(it) }
                }
            } else {
                // partes: cifras.pacote.1, cifras.pacote.2 … (na ordem do nome)
                arquivos.forEachIndexed { i, (uri, _) ->
                    contentResolver.openInputStream(uri)?.use { ent ->
                        File(pastaCifras, "cifras.pacote.${i + 1}").outputStream().use { ent.copyTo(it) }
                    }
                }
            }
            val tamanho = pastaCifras.listFiles()?.sumOf { it.length() } ?: 0L
            if (tamanho < 64) throw IllegalStateException("arquivo vazio")
            enviar("pacote-cifras", JSONObject().put("ok", true).put("arquivos", arquivos.size))
        } catch (e: Exception) {
            enviar("pacote-cifras", JSONObject().put("ok", false).put("mensagem", "Não foi possível importar o pacote: ${e.message}"))
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK || data == null) return
        if (requestCode == pedidoPacote) {
            val uris = mutableListOf<Uri>()
            val clip = data.clipData
            if (clip != null) for (i in 0 until clip.itemCount) uris.add(clip.getItemAt(i).uri)
            else data.data?.let { uris.add(it) }
            if (uris.isNotEmpty()) Thread { importarPacote(uris) }.start()
            return
        }
        if (requestCode == pedidoVoz) { data.data?.let { u -> Thread { receberVoz(u) }.start() }; return }
        if (requestCode != pedidoArquivo) return
        val uri = data.data ?: return
        Thread { importar(uri) }.start()
    }

    private fun importar(uri: Uri) {
        var nome = "Arquivo importado"
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) nome = c.getString(0) ?: nome
        }
        val mime = contentResolver.getType(uri) ?: ""
        val ext = nome.substringAfterLast('.', "").lowercase().ifEmpty {
            when {
                mime.contains("mpeg") -> "mp3"
                mime.startsWith("video") -> "mp4"
                else -> "m4a"
            }
        }
        val id = biblioteca.novoId()
        val pasta = biblioteca.pasta(id).apply { mkdirs() }
        try {
            contentResolver.openInputStream(uri)?.use { ent -> File(pasta, "midia.$ext").outputStream().use { ent.copyTo(it) } }
            if (biblioteca.midia(id) == null) throw IllegalStateException("formato não suportado (.$ext)")
            biblioteca.salvarInfo(id, JSONObject().apply {
                put("titulo", nome.substringBeforeLast('.'))
                put("canal", "Arquivo do celular")
                put("duracao", 0)
                put("momentos", JSONArray())
                put("semitons", 0)
                put("tomOriginal", "")
                put("criado", System.currentTimeMillis())
            })
            enviar("baixado", JSONObject().put("tarefa", "arquivo").put("musica", biblioteca.lerInfo(id)))
        } catch (e: Exception) {
            pasta.deleteRecursively()
            runOnUiThread { Toast.makeText(this, "Não foi possível importar: ${e.message}", Toast.LENGTH_LONG).show() }
        }
    }

    // ------------------------------------------------------------ ciclo de vida
    override fun onResume() {
        super.onResume()
        atualizador.aoVoltar()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // A interface trata o "voltar" (fecha a música aberta); se não houver o que fechar, sai do app
        web.evaluateJavascript("window.voltar ? window.voltar() : false") { r ->
            if (r != "true") finish()
        }
    }

    override fun onDestroy() {
        motor.liberar()
        previa.liberar()
        web.destroy()
        super.onDestroy()
    }
}
