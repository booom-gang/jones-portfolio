package com.jonesportfolio.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

data class AppUpdateInfo(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val releaseNotes: String,
    val forceUpdate: Boolean
)

object PortfolioApi {
    private const val CONNECT_TIMEOUT_MS = 30_000
    private const val READ_TIMEOUT_MS = 90_000

    suspend fun get(path: String, password: String? = null): JSONObject =
        withContext(Dispatchers.IO) { request("GET", path, null, password) }

    suspend fun send(
        method: String,
        path: String,
        body: JSONObject? = null,
        password: String? = null
    ): JSONObject = withContext(Dispatchers.IO) { request(method, path, body, password) }

    suspend fun downloadFile(url: String): ByteArray = withContext(Dispatchers.IO) {
        val target = if (url.startsWith("http://") || url.startsWith("https://")) url
        else "${BuildConfig.API_BASE_URL}${if (url.startsWith("/")) url else "/$url"}"
        val connection = (URL(target).openConnection() as HttpURLConnection).apply {
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("Accept", "*/*")
            addSupabaseApiKey(this, target)
        }
        try {
            val status = connection.responseCode
            if (status !in 200..299) {
                val response = connection.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                val message = try {
                    JSONObject(response).optString("error", "The file could not be downloaded (HTTP $status).")
                } catch (_: Exception) {
                    "The file could not be downloaded (HTTP $status)."
                }
                throw IOException(message)
            }
            connection.inputStream.use { input ->
                input.readBytes().takeIf { it.isNotEmpty() }
                    ?: throw IOException("The downloaded file is empty.")
            }
        } finally {
            connection.disconnect()
        }
    }

    suspend fun downloadFileWithProgress(
        url: String,
        file: File,
        onProgress: (bytesDownloaded: Long, totalBytes: Long) -> Unit
    ): File = withContext(Dispatchers.IO) {
        val target = if (url.startsWith("http://") || url.startsWith("https://")) url
        else "${BuildConfig.API_BASE_URL}${if (url.startsWith("/")) url else "/$url"}"
        val connection = (URL(target).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("Accept", "*/*")
            addSupabaseApiKey(this, target)
        }
        try {
            val status = connection.responseCode
            if (status !in 200..299) {
                val response = connection.errorStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
                val message = try {
                    JSONObject(response).optString("error", "The update package could not be downloaded (HTTP $status).")
                } catch (_: Exception) {
                    "The update package could not be downloaded (HTTP $status)."
                }
                throw IOException(message)
            }
            val contentLength = connection.contentLengthLong.let { if (it <= 0) connection.contentLength.toLong() else it }
            var totalRead = 0L
            val buffer = ByteArray(32 * 1024)
            file.outputStream().use { output ->
                connection.inputStream.use { input ->
                    var bytesRead: Int
                    while (input.read(buffer).also { bytesRead = it } != -1) {
                        output.write(buffer, 0, bytesRead)
                        totalRead += bytesRead
                        onProgress(totalRead, contentLength)
                    }
                }
            }
            if (file.length() == 0L) {
                throw IOException("Downloaded package file is empty.")
            }
            file
        } catch (error: Exception) {
            file.delete()
            throw error
        } finally {
            connection.disconnect()
        }
    }

    suspend fun checkAppUpdate(): AppUpdateInfo? = withContext(Dispatchers.IO) {
        try {
            val response = request("GET", "/api/app-version", null, null)
            val update = response.optJSONObject("appUpdate") ?: response
            val remoteCode = update.optInt("versionCode", 0)
            val remoteName = update.optString("versionName", "")
            val apkUrl = update.optString("apkUrl", "")
            if (remoteCode > BuildConfig.VERSION_CODE || (remoteName.isNotBlank() && remoteName != BuildConfig.VERSION_NAME && remoteCode >= BuildConfig.VERSION_CODE)) {
                AppUpdateInfo(
                    versionCode = remoteCode,
                    versionName = remoteName.ifBlank { "1.0.0" },
                    apkUrl = apkUrl,
                    releaseNotes = update.optString("releaseNotes", "A new update is available."),
                    forceUpdate = update.optBoolean("forceUpdate", false)
                )
            } else null
        } catch (_: Exception) {
            null
        }
    }

    suspend fun uploadFile(context: Context, uri: Uri, password: String): JSONObject =
        withContext(Dispatchers.IO) {
            val resolver = context.contentResolver
            val filename = displayName(context, uri).replace("\"", "_").replace("\r", "_").replace("\n", "_")
            if (!BuildConfig.API_BASE_URL.contains(".supabase.co/functions/v1")) {
                val boundary = "JonesPortfolio-${UUID.randomUUID()}"
                val mimeType = resolver.getType(uri) ?: "application/octet-stream"
                val connection = (URL("${BuildConfig.API_BASE_URL}/api/admin/files").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = READ_TIMEOUT_MS
                    doOutput = true
                    setChunkedStreamingMode(64 * 1024)
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("X-Admin-Password", password)
                    setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
                }
                try {
                    DataOutputStream(connection.outputStream).use { output ->
                        output.writeBytes("--$boundary\r\n")
                        output.writeBytes("Content-Disposition: form-data; name=\"file\"; filename=\"$filename\"\r\n")
                        output.writeBytes("Content-Type: $mimeType\r\n\r\n")
                        resolver.openInputStream(uri)?.use { input -> input.copyTo(output) }
                            ?: throw IOException("The selected file could not be opened.")
                        output.writeBytes("\r\n--$boundary--\r\n")
                    }
                    return@withContext readJsonResponse(connection)
                } finally {
                    connection.disconnect()
                }
            }
            val originalSize = fileInfo(context, uri).second
            val extension = filename.substringAfterLast('.', "").lowercase()
            val originalMimeType = resolver.getType(uri)?.lowercase()?.takeIf {
                it in setOf("application/pdf", "image/jpeg", "image/png", "image/webp")
            } ?: when (extension) {
                "pdf" -> "application/pdf"
                "jpg", "jpeg" -> "image/jpeg"
                "png" -> "image/png"
                "webp" -> "image/webp"
                else -> throw IOException("Choose a PDF, JPG, PNG, or WebP file.")
            }
            if (originalSize <= 0L) throw IOException("The selected file size could not be determined.")
            if (originalMimeType == "application/pdf" && originalSize > 10 * 1024 * 1024) {
                throw IOException("PDFs must be no larger than 10 MB.")
            }
            val preparedImage = if (originalMimeType.startsWith("image/")) {
                prepareImageFiles(context, uri, filename)
            } else null
            val mimeType = if (preparedImage != null) "image/webp" else originalMimeType
            val uploadFilename = if (preparedImage != null) "${filename.substringBeforeLast('.', filename)}.webp" else filename
            val mainFile = preparedImage?.first
            val thumbnailFile = preparedImage?.second
            val size = mainFile?.length() ?: originalSize
            if (mainFile == null && size > 10 * 1024 * 1024) {
                throw IOException("PDFs must be no larger than 10 MB.")
            }
            if (size > 25 * 1024 * 1024) {
                mainFile?.delete()
                thumbnailFile?.delete()
                throw IOException("Images must be no larger than 25 MB.")
            }
            var fileId: String? = null
            try {
                val presign = request(
                    "POST",
                    "/api/admin/files/presign",
                    JSONObject()
                        .put("filename", uploadFilename)
                        .put("mimeType", mimeType)
                        .put("size", size)
                        .apply { if (thumbnailFile != null) put("thumbnailSize", thumbnailFile.length()) },
                    password
                )
                val file = presign.getJSONObject("file")
                val uploadedFileId = file.getString("id")
                fileId = uploadedFileId
                val uploadHeaders = presign.getJSONObject("headers")
                postSignedFile(
                    context, uri, mainFile, presign.getString("uploadUrl"),
                    presign.optString("method", "POST"), uploadHeaders, mimeType, size
                )
                if (thumbnailFile != null) {
                    postSignedFile(
                        context, uri, thumbnailFile, presign.getString("thumbnailUploadUrl"),
                        "POST", uploadHeaders, "image/webp", thumbnailFile.length()
                    )
                }
                request("POST", "/api/admin/files/$uploadedFileId/confirm", JSONObject(), password)
            } catch (error: Exception) {
                if (fileId != null) {
                    try {
                        request("DELETE", "/api/admin/files/$fileId", null, password)
                    } catch (cleanupError: Exception) {
                        throw IOException("${error.message ?: "File upload failed."} The pending upload could not be cleaned up: ${cleanupError.message}", error)
                    }
                }
                throw error
            } finally {
                mainFile?.delete()
                thumbnailFile?.delete()
            }
        }

    suspend fun uploadVideo(
        context: Context,
        uri: Uri,
        password: String,
        filename: String,
        mimeType: String,
        size: Long
    ): JSONObject = withContext(Dispatchers.IO) {
        val presign = request(
            "POST",
            "/api/admin/videos/presign",
            JSONObject()
                .put("filename", filename)
                .put("mimeType", mimeType)
                .put("size", size),
            password
        )
        val file = presign.getJSONObject("file")
        val fileId = file.getString("id")
        try {
            putPresignedFile(context, uri, presign.getString("uploadUrl"), mimeType, size)
            request("POST", "/api/admin/videos/$fileId/confirm", JSONObject(), password)
            JSONObject().put("file", file)
        } catch (error: Exception) {
            try {
                request("DELETE", "/api/admin/files/$fileId", null, password)
            } catch (cleanupError: Exception) {
                throw IOException("${error.message ?: "Video upload failed."} The pending upload could not be cleaned up: ${cleanupError.message}", error)
            }
            throw error
        }
    }

    private fun prepareImageFiles(context: Context, uri: Uri, filename: String): Pair<File, File> {
        val sourceSize = fileInfo(context, uri).second
        if (sourceSize <= 0L || sourceSize > 25 * 1024 * 1024) {
            throw IOException("Images must be no larger than 25 MB.")
        }
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            ?: throw IOException("The selected image could not be opened.")
        if (bounds.outWidth < 1 || bounds.outHeight < 1
            || bounds.outWidth.toLong() * bounds.outHeight.toLong() > 40_000_000L) {
            throw IOException("Images must be valid and no larger than 40 megapixels.")
        }

        var sampleSize = 1
        while ((bounds.outWidth / sampleSize).toLong() * (bounds.outHeight / sampleSize) > 4_000_000L) {
            sampleSize *= 2
        }
        val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
            ?: throw IOException("The selected image could not be decoded.")
        var oriented = decoded
        var main: Bitmap? = null
        var thumbnail: Bitmap? = null
        var mainFile: File? = null
        var thumbnailFile: File? = null
        try {
            val orientation = resolver.openInputStream(uri)?.use {
                ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            } ?: ExifInterface.ORIENTATION_NORMAL
            val matrix = Matrix()
            when (orientation) {
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.setScale(-1f, 1f)
                ExifInterface.ORIENTATION_ROTATE_180 -> matrix.setRotate(180f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.setScale(1f, -1f)
                ExifInterface.ORIENTATION_TRANSPOSE -> {
                    matrix.setRotate(90f)
                    matrix.postScale(-1f, 1f)
                }
                ExifInterface.ORIENTATION_ROTATE_90 -> matrix.setRotate(90f)
                ExifInterface.ORIENTATION_TRANSVERSE -> {
                    matrix.setRotate(-90f)
                    matrix.postScale(-1f, 1f)
                }
                ExifInterface.ORIENTATION_ROTATE_270 -> matrix.setRotate(-90f)
            }
            if (!matrix.isIdentity) {
                oriented = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
            }
            val mainBitmap = resizeBitmap(oriented, 1600, 1600)
            main = mainBitmap
            val thumbnailBitmap = resizeBitmap(oriented, 480, 320)
            thumbnail = thumbnailBitmap
            val mainOutputFile = File.createTempFile("portfolio-main-", ".webp", context.cacheDir)
            mainFile = mainOutputFile
            val thumbnailOutputFile = File.createTempFile("portfolio-preview-", ".webp", context.cacheDir)
            thumbnailFile = thumbnailOutputFile
            if (!mainOutputFile.outputStream().use { mainBitmap.compress(Bitmap.CompressFormat.WEBP, 84, it) }
                || !thumbnailOutputFile.outputStream().use { thumbnailBitmap.compress(Bitmap.CompressFormat.WEBP, 72, it) }) {
                throw IOException("The image could not be converted to WebP.")
            }
            if (mainOutputFile.length() > 25 * 1024 * 1024 || thumbnailOutputFile.length() > 5 * 1024 * 1024) {
                throw IOException("The converted image exceeds the upload size limit.")
            }
            return mainOutputFile to thumbnailOutputFile
        } catch (error: Exception) {
            mainFile?.delete()
            thumbnailFile?.delete()
            throw error
        } finally {
            main?.recycle()
            thumbnail?.recycle()
            if (oriented !== decoded) oriented.recycle()
            decoded.recycle()
        }
    }

    private fun resizeBitmap(source: Bitmap, maxWidth: Int, maxHeight: Int): Bitmap {
        val scale = minOf(1f, maxWidth.toFloat() / source.width, maxHeight.toFloat() / source.height)
        val width = maxOf(1, (source.width * scale).toInt())
        val height = maxOf(1, (source.height * scale).toInt())
        val resized = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = android.graphics.Canvas(resized)
        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG or android.graphics.Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(source, null, android.graphics.Rect(0, 0, width, height), paint)
        return resized
    }

    private fun postSignedFile(
        context: Context,
        uri: Uri,
        localFile: File?,
        uploadUrl: String,
        method: String,
        headers: JSONObject,
        mimeType: String,
        size: Long
    ) {
        val connection = (URL(uploadUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            doOutput = true
            setFixedLengthStreamingMode(size)
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Content-Type", headers.optString("Content-Type", mimeType))
            if (headers.has("x-upsert")) setRequestProperty("x-upsert", headers.getString("x-upsert"))
            if (headers.has("apikey")) setRequestProperty("apikey", headers.getString("apikey"))
        }
        try {
            connection.outputStream.use { output ->
                val input = localFile?.inputStream() ?: context.contentResolver.openInputStream(uri)
                    ?: throw IOException("The selected file could not be opened.")
                input.use { it.copyTo(output) }
            }
            readJsonResponse(connection)
        } finally {
            connection.disconnect()
        }
    }

    fun fileInfo(context: Context, uri: Uri): Pair<String, Long> {
        val resolver = context.contentResolver
        var name = "upload"
        var size = -1L
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameIndex >= 0) name = cursor.getString(nameIndex) ?: name
                if (sizeIndex >= 0) size = cursor.getLong(sizeIndex)
            }
        }
        return name to size
    }

    private fun request(method: String, path: String, body: JSONObject?, password: String?): JSONObject {
        val target = if (path.startsWith("http://") || path.startsWith("https://")) path
        else "${BuildConfig.API_BASE_URL}${if (path.startsWith("/")) path else "/$path"}"
        val connection = (URL(target).openConnection() as HttpURLConnection).apply {
            setRequestMethodSafely(this, method)
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            setRequestProperty("Accept", "application/json")
            addSupabaseApiKey(this, target)
            if (password != null) setRequestProperty("X-Admin-Password", password)
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
        }

        try {
            if (body != null) {
                connection.outputStream.use { output ->
                    output.write(body.toString().toByteArray(Charsets.UTF_8))
                }
            }
            return readJsonResponse(connection)
        } finally {
            connection.disconnect()
        }
    }

    private fun putPresignedFile(context: Context, uri: Uri, uploadUrl: String, mimeType: String, size: Long) {
        val connection = (URL(uploadUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "PUT"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            doOutput = true
            setFixedLengthStreamingMode(size)
            setRequestProperty("Content-Type", mimeType)
        }

        try {
            connection.outputStream.use { output ->
                context.contentResolver.openInputStream(uri)?.use { input -> input.copyTo(output) }
                    ?: throw IOException("The selected video could not be opened.")
            }
            val status = connection.responseCode
            if (status !in 200..299) throw IOException("The video could not be uploaded to storage (HTTP $status).")
        } finally {
            connection.disconnect()
        }
    }

    private fun readJsonResponse(connection: HttpURLConnection): JSONObject {
        val status = connection.responseCode
        val stream = if (status in 200..299) connection.inputStream else connection.errorStream
        val response = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
        if (status !in 200..299) {
            val message = try {
                JSONObject(response).optString("error", "The request could not be completed (HTTP $status).")
            } catch (_: Exception) {
                "The request could not be completed (HTTP $status)."
            }
            throw IOException(message)
        }
        return if (response.isBlank()) JSONObject() else JSONObject(response)
    }

    private fun setRequestMethodSafely(connection: HttpURLConnection, method: String) {
        try {
            connection.requestMethod = method
        } catch (_: java.net.ProtocolException) {
            var setField = false
            try {
                var clazz: Class<*>? = connection::class.java
                while (clazz != null && clazz != java.lang.Object::class.java) {
                    try {
                        val field = clazz.getDeclaredField("method")
                        field.isAccessible = true
                        field.set(connection, method)
                        setField = true
                        break
                    } catch (_: Exception) {
                        clazz = clazz.superclass
                    }
                }
            } catch (_: Exception) {
            }
            if (!setField) {
                connection.setRequestProperty("X-HTTP-Method-Override", method)
                try {
                    connection.requestMethod = if (method == "PATCH") "POST" else method
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun addSupabaseApiKey(connection: HttpURLConnection, target: String) {
        val apiHost = URL(BuildConfig.API_BASE_URL).host
        val targetHost = URL(target).host
        if (apiHost.endsWith(".supabase.co") && targetHost == apiHost
            && BuildConfig.SUPABASE_PUBLISHABLE_KEY.isNotBlank()) {
            connection.setRequestProperty("apikey", BuildConfig.SUPABASE_PUBLISHABLE_KEY)
        }
    }

    private fun displayName(context: Context, uri: Uri): String {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (index >= 0) return cursor.getString(index) ?: "upload"
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "upload"
    }
}
