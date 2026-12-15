package br.com.transpositor

import android.content.Context
import android.os.Handler
import android.os.Looper
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import org.json.JSONObject

/** Prévia: toca um trecho da música direto da internet, sem baixar, para conferir antes de importar. */
class Previa(context: Context, private val aoErro: (String) -> Unit) {

    private val principal = Handler(Looper.getMainLooper())
    private val player: ExoPlayer = ExoPlayer.Builder(context)
        .setMediaSourceFactory(
            DefaultMediaSourceFactory(
                // internet (prévia) e arquivos do aparelho (cliques da calibração)
                DefaultDataSource.Factory(
                    context,
                    DefaultHttpDataSource.Factory()
                        .setUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36")
                        .setAllowCrossProtocolRedirects(true)
                )
            )
        )
        .build().apply {
            setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                false
            )
            addListener(object : Player.Listener {
                override fun onPlayerError(error: PlaybackException) {
                    aoErro("Não consegui tocar a prévia (${error.errorCodeName}).")
                }
            })
        }

    @Volatile var id: String = ""
        private set

    @Volatile
    var estadoJson: String = "{}"
        private set

    private val relogio = object : Runnable {
        override fun run() {
            val dur = if (player.duration == C.TIME_UNSET) 0L else player.duration
            estadoJson = JSONObject()
                .put("id", id)
                .put("pos", player.currentPosition)
                .put("dur", dur)
                .put("tocando", player.isPlaying)
                .put("carregando", player.playbackState == Player.STATE_BUFFERING)
                .put("terminou", player.playbackState == Player.STATE_ENDED)
                .toString()
            principal.postDelayed(this, 40)
        }
    }

    init {
        principal.post(relogio)
    }

    fun tocar(id: String, url: String, inicioMs: Long) = principal.post {
        this.id = id
        player.setMediaItem(MediaItem.fromUri(url))
        player.prepare()
        if (inicioMs > 0) player.seekTo(inicioMs)
        player.playWhenReady = true
    }

    fun parar() = principal.post {
        player.stop()
        id = ""
    }

    fun pular(ms: Long) = principal.post {
        val dur = if (player.duration == C.TIME_UNSET) Long.MAX_VALUE else player.duration
        player.seekTo((player.currentPosition + ms).coerceIn(0, maxOf(0, dur - 1000)))
    }

    fun liberar() = principal.post {
        principal.removeCallbacks(relogio)
        player.release()
    }
}
