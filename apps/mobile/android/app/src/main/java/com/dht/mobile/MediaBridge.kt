package com.dht.mobile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.tasm.behavior.LynxContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.math.max

class MediaBridge(context: Context) : LynxModule(context) {
    @LynxMethod
    fun pickImage(callback: Callback) {
        val activity = (mContext as? LynxContext)?.getContext() as? MainActivity
        if (activity == null) {
            callback.invoke(responseError("Photo selection requires an active Android screen"))
            return
        }

        synchronized(MediaBridge::class.java) {
            if (pendingCallback != null) {
                callback.invoke(responseError("A photo selection is already in progress"))
                return
            }
            pendingCallback = callback
        }
        try {
            activity.launchImagePicker()
        } catch (error: Exception) {
            synchronized(MediaBridge::class.java) {
                if (pendingCallback === callback) pendingCallback = null
            }
            callback.invoke(responseError(error.message ?: "Could not open the photo picker"))
        }
    }

    @LynxMethod
    fun openUrl(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme != "http" && uri.scheme != "https") {
            throw IllegalArgumentException("Only HTTP and HTTPS links can be opened")
        }
        val context = (mContext as? LynxContext)?.getContext()
            ?: throw IllegalStateException("No Android activity is available")
        context.startActivity(
            Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }

    @LynxMethod
    fun copyText(text: String) {
        val context = (mContext as? LynxContext)?.getContext()
            ?: throw IllegalStateException("No Android activity is available")
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("DHT", text))
    }

    companion object {
        private const val MAX_IMAGE_BYTES = 4 * 1024 * 1024
        private const val MAX_DIMENSION = 2048
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        private var pendingCallback: Callback? = null

        fun onImagePicked(context: Context, uri: Uri?) {
            val callback = synchronized(MediaBridge::class.java) {
                pendingCallback.also { pendingCallback = null }
            } ?: return

            if (uri == null) {
                callback.invoke(success(JSONObject.NULL))
                return
            }

            scope.launch {
                try {
                    val image = withContext(Dispatchers.IO) { encodeImage(context, uri) }
                    callback.invoke(success(image))
                } catch (error: Exception) {
                    callback.invoke(responseError(error.message ?: "Could not read the selected photo"))
                }
            }
        }

        private fun encodeImage(context: Context, uri: Uri): JSONObject {
            val resolver = context.contentResolver
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            val boundsStream = resolver.openInputStream(uri)
                ?: throw IllegalStateException("Could not open the selected photo")
            boundsStream.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                throw IllegalArgumentException("The selected file is not a readable image")
            }

            var sampleSize = 1
            while (
                bounds.outWidth / sampleSize > MAX_DIMENSION ||
                bounds.outHeight / sampleSize > MAX_DIMENSION
            ) {
                sampleSize *= 2
            }
            val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            var bitmap = resolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, options)
            } ?: throw IllegalStateException("Could not decode the selected photo")
            var bytes = compress(bitmap)
            while (bytes.size > MAX_IMAGE_BYTES && (bitmap.width > 1024 || bitmap.height > 1024)) {
                val resized = Bitmap.createScaledBitmap(
                    bitmap,
                    max(1, (bitmap.width * 0.75).toInt()),
                    max(1, (bitmap.height * 0.75).toInt()),
                    true
                )
                bitmap.recycle()
                bitmap = resized
                bytes = compress(bitmap)
            }
            bitmap.recycle()
            if (bytes.size > MAX_IMAGE_BYTES) {
                throw IllegalArgumentException("The selected photo is too large to upload")
            }

            val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
            val label = "image/jpeg · ${max(1, bytes.size / 1024)} KB"
            return JSONObject()
                .put("base64", base64)
                .put("mimeType", "image/jpeg")
                .put("label", label)
        }

        private fun compress(bitmap: Bitmap): ByteArray {
            val output = ByteArrayOutputStream()
            var quality = 88
            do {
                output.reset()
                bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output)
                quality -= 8
            } while (output.size() > MAX_IMAGE_BYTES && quality >= 48)
            return output.toByteArray()
        }

        private fun success(data: Any) =
            JSONObject().put("ok", true).put("data", data).toString()

        private fun responseError(message: String) =
            JSONObject().put("ok", false).put("error", message).toString()
    }
}
