package br.com.transpositor

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Atualização do próprio app: consulta a última versão publicada nas Releases do GitHub,
 * baixa o APK do tipo de processador do celular e abre o instalador do Android.
 */
class Atualizador(private val app: MainActivity) {

    private val endereco = "https://api.github.com/repos/johnwsalvador/transpositor.mp4/releases/latest"

    @Volatile private var urlApk: String? = null
    @Volatile private var baixando = false
    @Volatile private var pendente: File? = null

    fun versaoAtual(): Long =
        PackageInfoCompat.getLongVersionCode(app.packageManager.getPackageInfo(app.packageName, 0))

    private fun sufixoAbi(): String =
        if (Build.SUPPORTED_ABIS.any { it == "arm64-v8a" }) "arm64" else "armv7"

    private fun abrir(url: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15000
            readTimeout = 30000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "Transpositor-Android")
            setRequestProperty("Accept", "application/vnd.github+json")
        }

    /** silencioso = true: só avisa a interface se houver versão nova. */
    fun verificar(silencioso: Boolean) {
        Thread {
            try {
                val con = abrir(endereco)
                val codigo = con.responseCode
                if (codigo != 200) throw IllegalStateException("GitHub respondeu $codigo")
                val rel = JSONObject(con.inputStream.bufferedReader().use { it.readText() })
                con.disconnect()
                val tag = rel.optString("tag_name")
                val nova = tag.substringAfterLast('.').toLongOrNull() ?: 0L
                val atual = versaoAtual()
                val assets = rel.optJSONArray("assets")
                var tamanho = 0L
                urlApk = null
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.getJSONObject(i)
                        val nome = a.optString("name")
                        if (nome.endsWith(".apk") && nome.contains(sufixoAbi())) {
                            urlApk = a.optString("browser_download_url")
                            tamanho = a.optLong("size")
                        }
                    }
                }
                val disponivel = nova > atual && urlApk != null
                if (disponivel || !silencioso) {
                    app.enviar("atualizacao", JSONObject().apply {
                        put("disponivel", disponivel)
                        put("nova", tag.removePrefix("v"))
                        put("atual", "1.0.$atual")
                        put("notas", rel.optString("body", ""))
                        put("tamanhoMb", Math.round(tamanho / 100_000.0) / 10.0)
                    })
                }
            } catch (e: Exception) {
                if (!silencioso) app.enviar("atualizacao", JSONObject()
                    .put("erro", "Não foi possível verificar agora (sem internet?)."))
            }
        }.start()
    }

    fun baixarEInstalar() {
        val url = urlApk
        if (url == null) { verificar(false); return }
        if (baixando) return
        baixando = true
        Thread {
            try {
                val pasta = File(app.cacheDir, "atualizacao").apply { mkdirs() }
                pasta.listFiles()?.forEach { it.delete() }
                val destino = File(pasta, "Transpositor.apk")
                val con = abrir(url)
                con.setRequestProperty("Accept", "application/octet-stream")
                if (con.responseCode != 200) throw IllegalStateException("download respondeu ${con.responseCode}")
                val total = con.contentLengthLong
                var lido = 0L
                var ultimo = -1
                con.inputStream.use { ent ->
                    destino.outputStream().use { saida ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = ent.read(buf)
                            if (n < 0) break
                            saida.write(buf, 0, n)
                            lido += n
                            val p = if (total > 0) (lido * 100 / total).toInt() else 0
                            if (p != ultimo) {
                                ultimo = p
                                app.enviar("atualizacao-progresso", JSONObject().put("progresso", p))
                            }
                        }
                    }
                }
                con.disconnect()
                app.runOnUiThread { instalar(destino) }
            } catch (e: Exception) {
                app.enviar("atualizacao", JSONObject().put("erro", "Falha ao baixar a atualização: ${e.message}"))
            } finally {
                baixando = false
            }
        }.start()
    }

    private fun instalar(apk: File) {
        if (!app.packageManager.canRequestPackageInstalls()) {
            // O Android exige liberar "instalar apps desconhecidos" para o Transpositor uma única vez
            pendente = apk
            app.enviar("atualizacao", JSONObject().put("permissao", true))
            app.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${app.packageName}")))
            return
        }
        pendente = null
        val uri = FileProvider.getUriForFile(app, "br.com.transpositor.arquivos", apk)
        val i = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        app.startActivity(i)
    }

    /** Chamado quando o usuário volta da tela de permissão. */
    fun aoVoltar() {
        val apk = pendente ?: return
        if (app.packageManager.canRequestPackageInstalls() && apk.exists()) instalar(apk)
    }
}
