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
    private lateinit var web: WebView

    @Volatile
    var motorYoutubePronto = false
        private set

    @Volatile
    private var linkCompartilhado: String? = null

    private val pedidoArquivo = 4201

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        biblioteca = Biblioteca(this)
        atualizador = Atualizador(this)
        motor = Motor(this) { tocando ->
            runOnUiThread {
                if (tocando) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }

        val carregador = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/biblioteca/", WebViewAssetLoader.InternalStoragePathHandler(this, biblioteca.raiz))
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
    }

    private fun lerLinkCompartilhado(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val texto = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
        linkCompartilhado = Regex("https?://\\S*(youtube\\.com|youtu\\.be)\\S*").find(texto)?.value
    }

    fun consumirLinkCompartilhado(): String? = linkCompartilhado.also { linkCompartilhado = null }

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

    fun salvarEmDownloads(id: String): String {
        val f = biblioteca.midia(id) ?: return "Arquivo não encontrado."
        if (Build.VERSION.SDK_INT < 29) return "No seu Android, use o botão Enviar e escolha onde salvar."
        return try {
            val nome = nomeAmigavel(id, f)
            val valores = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, nome)
                put(MediaStore.Downloads.MIME_TYPE, tipoMime(f))
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Transpositor")
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, valores)
                ?: return "Não foi possível salvar."
            contentResolver.openOutputStream(uri)?.use { saida -> f.inputStream().use { it.copyTo(saida) } }
            "Salvo em Downloads/Transpositor/$nome"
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

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != pedidoArquivo || resultCode != RESULT_OK) return
        val uri = data?.data ?: return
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
        web.destroy()
        super.onDestroy()
    }
}
