package com.jonesportfolio.app

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import coil.ImageLoader
import coil.decode.SvgDecoder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.ArrayList
import java.util.HashSet

private val Ink = Color(0xFF172522)
private val Muted = Color(0xFF50615D)
private val Teal = Color(0xFF075E59)
private val TealDark = Color(0xFF064641)
private val Wash = Color(0xFFEFF4F1)
private val Paper = Color(0xFFF7F8F6)
private val Line = Color(0xFFCBD6D1)
private val White = Color.White
private val Danger = Color(0xFFA42E25)
private val Success = Color(0xFF17613C)
private val Amber = Color(0xFF694D00)

private val mobileNavigationSections = listOf(
    "Introduction" to 0,
    "About me" to 2,
    "Key skills" to 3,
    "Services I offer" to 4,
    "Sample projects" to 5,
    "Tools I use" to 6,
    "Contact" to 7
)

private val adminSections = listOf(
    "overview" to "Overview",
    "settings" to "Site content",
    "services" to "Services",
    "projects" to "Projects",
    "testimonials" to "Testimonials",
    "messages" to "Inbox",
    "storage" to "Storage",
    "account" to "Account"
)

private val siteFields = listOf(
    InputField("name", "Display name"),
    InputField("positioning", "Short description", multiline = true),
    InputField("email", "Email address"),
    InputField("phone", "Phone number"),
    InputField("whatsapp", "WhatsApp number"),
    InputField("linkedin", "LinkedIn URL"),
    InputField("booking", "Booking URL"),
    InputField("availability.hours", "Availability"),
    InputField("availability.overlap", "Time-zone overlap"),
    InputField("about", "About", multiline = true),
    InputField("onboardingSteps", "Onboarding steps (one per line)", multiline = true),
    InputField("communication.daily", "Daily communication", multiline = true),
    InputField("communication.weekly", "Weekly check-in", multiline = true),
    InputField("communication.responseTime", "Response time", multiline = true),
    InputField("confidentiality", "Confidentiality points (one per line)", multiline = true),
    InputField("ndaText", "NDA / confidentiality note", multiline = true),
    InputField("tools", "Tools (one per line)", multiline = true),
    InputField("offer.title", "Offer title"),
    InputField("offer.price", "Offer price"),
    InputField("offer.slots", "Offer availability note", multiline = true),
    InputField("offer.text", "Offer description", multiline = true),
    InputField("offer.includes", "Offer inclusions (one per line)", multiline = true),
    InputField("seoTitle", "Page title"),
    InputField("seoDescription", "Search description", multiline = true)
)

private val arraySettingPaths = setOf("onboardingSteps", "confidentiality", "tools", "offer.includes")

private data class AdminData(
    val settings: JSONObject,
    val services: List<JSONObject>,
    val projects: List<JSONObject>,
    val testimonials: List<JSONObject>,
    val messages: List<JSONObject>,
    val storage: JSONObject
)

private data class InputField(
    val key: String,
    val label: String,
    val multiline: Boolean = false,
    val secret: Boolean = false
)

private data class EditDialogState(
    val title: String,
    val fields: List<InputField>,
    val initial: Map<String, String>,
    val save: suspend (Map<String, String>) -> Unit
)

private data class ConfirmState(
    val title: String,
    val message: String,
    val action: suspend () -> Unit
)

private data class UploadTarget(val kind: String, val projectId: String? = null, val field: String? = null)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Teal,
                    onPrimary = White,
                    secondary = TealDark,
                    background = Paper,
                    surface = White,
                    onSurface = Ink,
                    error = Danger
                )
            ) {
                PortfolioApp()
            }
        }
    }
}

@Composable
private fun PortfolioApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var tab by rememberSaveable { mutableStateOf("home") }
    val homeListState = rememberLazyListState()
    var menuExpanded by rememberSaveable { mutableStateOf(false) }
    var pendingHomeSection by remember { mutableStateOf<Int?>(null) }
    var pdfFile by remember { mutableStateOf<File?>(null) }
    var pdfReturnTab by rememberSaveable { mutableStateOf("home") }
    var adminSection by rememberSaveable { mutableStateOf("overview") }
    var content by remember { mutableStateOf<JSONObject?>(null) }
    var admin by remember { mutableStateOf<AdminData?>(null) }
    var adminPassword by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var loginError by remember { mutableStateOf("") }
    var editor by remember { mutableStateOf<EditDialogState?>(null) }
    var confirmation by remember { mutableStateOf<ConfirmState?>(null) }
    var pendingUpload by remember { mutableStateOf<UploadTarget?>(null) }
    var loginPassword by remember { mutableStateOf("") }
    var availableUpdate by remember { mutableStateOf<AppUpdateInfo?>(null) }
    var showUpdateScreen by remember { mutableStateOf(false) }
    var downloadingUpdate by remember { mutableStateOf(false) }
    var updateProgress by remember { mutableStateOf(0f) }
    var bytesDownloaded by remember { mutableStateOf(0L) }
    var totalBytes by remember { mutableStateOf(0L) }
    var updateError by remember { mutableStateOf("") }
    var downloadedApkFile by remember { mutableStateOf<File?>(null) }

    fun startUpdateDownload(update: AppUpdateInfo) {
        scope.launch {
            downloadingUpdate = true
            updateError = ""
            updateProgress = 0f
            bytesDownloaded = 0L
            totalBytes = 0L
            downloadedApkFile = null
            try {
                val apkFile = File(context.cacheDir, "JonesPortfolio-v${update.versionName}.apk")
                if (apkFile.exists()) apkFile.delete()
                PortfolioApi.downloadFileWithProgress(update.apkUrl, apkFile) { downloaded, total ->
                    bytesDownloaded = downloaded
                    totalBytes = total
                    updateProgress = if (total > 0) downloaded.toFloat() / total.toFloat() else 0f
                }
                downloadedApkFile = apkFile
                downloadingUpdate = false
                try {
                    installApk(context, apkFile)
                } catch (installError: Exception) {
                    updateError = installError.message ?: "Could not launch package installer."
                }
            } catch (error: Exception) {
                downloadingUpdate = false
                updateError = error.message ?: "Failed to download update package."
            }
        }
    }

    fun checkUpdate(currentContent: JSONObject? = content) {
        scope.launch {
            val update = PortfolioApi.checkAppUpdate()
            if (update != null) {
                availableUpdate = update
                if (update.forceUpdate) showUpdateScreen = true
            } else {
                val settingsUpdate = currentContent?.optJSONObject("appUpdate")
                    ?: currentContent?.optJSONObject("settings")?.optJSONObject("appUpdate")
                if (settingsUpdate != null) {
                    val remoteCode = settingsUpdate.optInt("versionCode", 0)
                    val remoteName = settingsUpdate.optString("versionName", "")
                    if (remoteCode > BuildConfig.VERSION_CODE || (remoteName.isNotBlank() && remoteName != BuildConfig.VERSION_NAME && remoteCode >= BuildConfig.VERSION_CODE)) {
                        val parsed = AppUpdateInfo(
                            versionCode = remoteCode,
                            versionName = remoteName.ifBlank { "1.0.0" },
                            apkUrl = settingsUpdate.optString("apkUrl", ""),
                            releaseNotes = settingsUpdate.optString("releaseNotes", "A new update is available."),
                            forceUpdate = settingsUpdate.optBoolean("forceUpdate", false)
                        )
                        availableUpdate = parsed
                        if (parsed.forceUpdate) showUpdateScreen = true
                    }
                }
            }
        }
    }

    suspend fun refreshPublic() {
        val response = PortfolioApi.get("/api/content")
        content = response
        context.getSharedPreferences("portfolio-cache", Context.MODE_PRIVATE)
            .edit()
            .putString("public-content", response.toString())
            .apply()
    }

    fun closePdf() {
        pdfFile?.delete()
        pdfFile = null
        tab = pdfReturnTab
    }

    fun openPdf(url: String) {
        if (busy) return
        pdfReturnTab = tab
        scope.launch {
            busy = true
            notice = ""
            var downloadedFile: File? = null
            try {
                val bytes = PortfolioApi.downloadFile(url)
                downloadedFile = withContext(Dispatchers.IO) {
                    File.createTempFile("portfolio-project-", ".pdf", context.cacheDir).apply {
                        try {
                            writeBytes(bytes)
                        } catch (error: Exception) {
                            delete()
                            throw error
                        }
                    }
                }
                pdfFile?.delete()
                pdfFile = downloadedFile
                tab = "pdf"
            } catch (error: CancellationException) {
                downloadedFile?.delete()
                throw error
            } catch (error: Exception) {
                downloadedFile?.delete()
                notice = error.message ?: "The project PDF could not be opened."
            } finally {
                busy = false
            }
        }
    }

    suspend fun refreshAdmin(secret: String): AdminData {
        val settings = PortfolioApi.get("/api/admin/settings", secret).getJSONObject("settings")
        val services = PortfolioApi.get("/api/admin/services", secret).getJSONArray("services").objects()
        val projects = PortfolioApi.get("/api/admin/projects", secret).getJSONArray("projects").objects()
        val testimonials = PortfolioApi.get("/api/admin/testimonials", secret).getJSONArray("testimonials").objects()
        val messages = PortfolioApi.get("/api/admin/messages", secret).getJSONArray("messages").objects()
        val storage = PortfolioApi.get("/api/admin/storage", secret)
        return AdminData(settings, services, projects, testimonials, messages, storage)
    }

    fun perform(success: String? = null, action: suspend () -> Unit) {
        scope.launch {
            busy = true
            notice = ""
            try {
                action()
                if (success != null) notice = success
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                notice = error.message ?: "The request could not be completed."
            } finally {
                busy = false
            }
        }
    }

    fun saveSettings(next: JSONObject, secret: String) {
        perform("Site content saved.") {
            PortfolioApi.send("PUT", "/api/admin/settings", next, secret)
            refreshPublic()
            admin = refreshAdmin(secret)
        }
    }

    fun onPickedFile(uri: Uri?) {
        val target = pendingUpload
        val secret = adminPassword
        if (uri == null || target == null || secret == null) {
            pendingUpload = null
            return
        }

        perform {
            when (target.kind) {
                "headshot" -> {
                    val uploaded = PortfolioApi.uploadFile(context, uri, secret).getJSONObject("file")
                    try {
                        val next = admin!!.settings.copyJson().put("headshotFileId", uploaded.getString("id"))
                        PortfolioApi.send("PUT", "/api/admin/settings", next, secret)
                    } catch (error: Exception) {
                        try {
                            PortfolioApi.send("DELETE", "/api/admin/files/${uploaded.getString("id")}", null, secret)
                        } catch (cleanupError: Exception) {
                            throw IOException("${error.message} Unused upload cleanup also failed: ${cleanupError.message}", error)
                        }
                        throw error
                    }
                }
                "video" -> {
                    val (filename, size) = PortfolioApi.fileInfo(context, uri)
                    if (size < 1 || size > 250L * 1024 * 1024) {
                        throw IOException("Choose an MP4, WebM, or MOV video up to 250 MB.")
                    }
                    val mimeType = context.contentResolver.getType(uri)
                        ?: when (filename.substringAfterLast('.', "").lowercase()) {
                            "mp4" -> "video/mp4"
                            "webm" -> "video/webm"
                            "mov" -> "video/quicktime"
                            else -> ""
                        }
                    if (mimeType !in setOf("video/mp4", "video/webm", "video/quicktime")) {
                        throw IOException("Choose an MP4, WebM, or MOV video.")
                    }
                    val uploaded = PortfolioApi.uploadVideo(context, uri, secret, filename, mimeType, size)
                        .getJSONObject("file")
                    try {
                        val next = admin!!.settings.copyJson()
                            .put("videoFileId", uploaded.getString("id"))
                            .put("videoEmbedUrl", "")
                        PortfolioApi.send("PUT", "/api/admin/settings", next, secret)
                    } catch (error: Exception) {
                        try {
                            PortfolioApi.send("DELETE", "/api/admin/files/${uploaded.getString("id")}", null, secret)
                        } catch (cleanupError: Exception) {
                            throw IOException("${error.message} Unused video cleanup also failed: ${cleanupError.message}", error)
                        }
                        throw error
                    }
                }
                "project" -> {
                    val project = admin!!.projects.firstOrNull { it.optString("_id") == target.projectId }
                        ?: throw IOException("The project no longer exists.")
                    val uploaded = PortfolioApi.uploadFile(context, uri, secret).getJSONObject("file")
                    try {
                        val field = target.field ?: throw IOException("The upload type is invalid.")
                        val payload = projectPayload(project, fileId = uploaded.getString("id"), fileField = field)
                        PortfolioApi.send("PUT", "/api/admin/projects/${project.getString("_id")}", payload, secret)
                    } catch (error: Exception) {
                        try {
                            PortfolioApi.send("DELETE", "/api/admin/files/${uploaded.getString("id")}", null, secret)
                        } catch (cleanupError: Exception) {
                            throw IOException("${error.message} Unused upload cleanup also failed: ${cleanupError.message}", error)
                        }
                        throw error
                    }
                }
            }
            refreshPublic()
            admin = refreshAdmin(secret)
            notice = when (target.kind) {
                "headshot" -> "Profile photo updated."
                "video" -> "Introduction video updated."
                else -> "Project file uploaded."
            }
        }
        pendingUpload = null
    }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent(), ::onPickedFile)
    val documentPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument(), ::onPickedFile)

    LaunchedEffect(Unit) {
        val saved = context.getSharedPreferences("portfolio-cache", Context.MODE_PRIVATE)
            .getString("public-content", null)
        if (saved != null) {
            content = try {
                JSONObject(saved)
            } catch (_: Exception) {
                null
            }
        }
        loading = content == null
        try {
            refreshPublic()
            checkUpdate(content)
        } catch (error: Exception) {
            notice = error.message ?: "The portfolio could not be loaded."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(tab, pendingHomeSection, content) {
        when {
            tab == "home" && pendingHomeSection != null && content != null -> {
                pendingHomeSection?.let { homeListState.animateScrollToItem(it) }
                pendingHomeSection = null
            }
            tab == "contact" && content != null -> {
                tab = "home"
                homeListState.animateScrollToItem(7)
            }
        }
    }

    fun refresh() {
        val secret = adminPassword
        scope.launch {
            refreshing = true
            try {
                refreshPublic()
                checkUpdate(content)
                if (secret != null) admin = refreshAdmin(secret)
            } catch (error: Exception) {
                notice = error.message ?: "Refresh failed."
            } finally {
                refreshing = false
            }
        }
    }

    fun confirm(title: String, message: String, action: suspend () -> Unit) {
        confirmation = ConfirmState(title, message, action)
    }

    fun openEditor(
        title: String,
        fields: List<InputField>,
        initial: Map<String, String>,
        save: suspend (Map<String, String>) -> Unit
    ) {
        editor = EditDialogState(title, fields, initial, save)
    }

    val settings = content?.optJSONObject("settings") ?: JSONObject()
    val displayName = settings.optString("name", "Jones Portfolio").ifBlank { "Jones Portfolio" }
    val secret = adminPassword
    val adminState = admin

    BackHandler(enabled = editor != null || tab != "home") {
        when {
            editor != null -> editor = null
            tab == "pdf" -> closePdf()
            tab == "admin" && adminSection != "overview" -> adminSection = "overview"
            else -> tab = "home"
        }
    }

    Scaffold(
        containerColor = Paper,
        topBar = {
            Surface(color = Paper, shadowElevation = 1.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    if (tab == "pdf") {
                        TextButton(onClick = ::closePdf) { Text("‹ Back") }
                        Text("Project PDF", color = Ink, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    } else {
                        Text(
                            displayName,
                            color = Ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            fontWeight = FontWeight.ExtraBold,
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.weight(1f)
                        )
                        availableUpdate?.let { update ->
                            Surface(
                                color = Teal,
                                shape = RoundedCornerShape(20.dp),
                                modifier = Modifier
                                    .padding(end = 8.dp)
                                    .clickable { showUpdateScreen = true }
                            ) {
                                Text(
                                    "Update v${update.versionName}",
                                    color = White,
                                    fontWeight = FontWeight.Bold,
                                    style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                                )
                            }
                        }
                        Box {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .background(White, RoundedCornerShape(4.dp))
                                    .border(1.dp, Line, RoundedCornerShape(4.dp))
                                    .clickable { menuExpanded = !menuExpanded }
                                    .semantics { contentDescription = "Open navigation menu" },
                                contentAlignment = Alignment.Center
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    repeat(3) {
                                        Box(Modifier.width(20.dp).height(2.dp).background(Ink))
                                    }
                                }
                            }
                            DropdownMenu(
                                expanded = menuExpanded,
                                onDismissRequest = { menuExpanded = false },
                                modifier = Modifier.widthIn(min = 224.dp, max = 280.dp),
                                shape = RoundedCornerShape(4.dp),
                                containerColor = White,
                                shadowElevation = 12.dp,
                                border = BorderStroke(1.dp, Line)
                            ) {
                                mobileNavigationSections.forEach { (label, index) ->
                                    val selected = tab == "home" && homeListState.firstVisibleItemIndex == index
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                label,
                                                color = if (selected) TealDark else Ink,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                                            )
                                        },
                                        leadingIcon = {
                                            Box(
                                                Modifier.width(3.dp)
                                                    .height(22.dp)
                                                    .background(if (selected) Teal else White)
                                            )
                                        },
                                        modifier = Modifier.padding(horizontal = 5.dp)
                                            .background(if (selected) Color(0xFFE3EFEA) else White, RoundedCornerShape(3.dp)),
                                        onClick = {
                                            menuExpanded = false
                                            pendingHomeSection = index
                                            tab = "home"
                                        }
                                    )
                                }
                                DropdownMenuItem(
                                    text = { Text("Admin") },
                                    onClick = {
                                        menuExpanded = false
                                        pendingHomeSection = null
                                        tab = "admin"
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().padding(padding)) {
            if (notice.isNotBlank()) {
                Surface(color = Wash, modifier = Modifier.fillMaxWidth().clickable { notice = "" }) {
                    Text(notice, modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp), color = TealDark, style = MaterialTheme.typography.bodySmall)
                }
            }
            if (busy) {
                LinearBusyIndicator()
            }
            if (showUpdateScreen && availableUpdate != null) {
                UpdatePage(
                    update = availableUpdate!!,
                    downloading = downloadingUpdate,
                    progress = updateProgress,
                    bytesDownloaded = bytesDownloaded,
                    totalBytes = totalBytes,
                    error = updateError,
                    onStartDownload = { startUpdateDownload(availableUpdate!!) },
                    onDismiss = { showUpdateScreen = false },
                    onInstallLocalFile = {
                        downloadedApkFile?.let { apkFile ->
                            try {
                                installApk(context, apkFile)
                            } catch (err: Exception) {
                                updateError = err.message ?: "Failed to launch package installer."
                            }
                        }
                    },
                    hasDownloadedFile = downloadedApkFile != null && downloadedApkFile!!.exists() && downloadedApkFile!!.length() > 0L
                )
            } else if (loading && content == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Surface(
                            color = Teal,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.size(68.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text("J", color = White, style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.ExtraBold)
                            }
                        }
                        CircularProgressIndicator(color = Teal)
                        Text(
                            "v${BuildConfig.VERSION_NAME}",
                            color = Muted,
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            } else when (tab) {
                "home", "contact" -> if (content == null) NetworkError(notice, ::refresh) else PublicHome(
                    content = content,
                    listState = homeListState,
                    onContact = {
                        pendingHomeSection = 7
                        tab = "home"
                    },
                    onAdmin = { tab = "admin" },
                    onProjects = { tab = "projects" },
                    onOpenLink = { openLink(context, it) { notice = it } },
                    onOpenPdf = ::openPdf,
                    onRefresh = ::refresh,
                    refreshing = refreshing
                )
                "projects" -> if (content == null) NetworkError(notice, ::refresh) else PublicProjects(
                    projects = content?.optJSONArray("projects").objects(),
                    refreshing = refreshing,
                    onRefresh = ::refresh,
                    onOpenPdf = ::openPdf
                )
                "pdf" -> pdfFile?.let { PdfReader(it) }
                    ?: NetworkError("The PDF could not be opened.", ::closePdf)
                "admin" -> {
                    if (secret == null || adminState == null) {
                        AdminLogin(
                            password = loginPassword,
                            error = loginError,
                            busy = busy,
                            onPasswordChange = { loginPassword = it },
                            onLogin = {
                                loginError = ""
                                scope.launch {
                                    busy = true
                                    try {
                                        PortfolioApi.send("POST", "/api/admin/login", JSONObject().put("password", loginPassword))
                                        val loaded = refreshAdmin(loginPassword)
                                        adminPassword = loginPassword
                                        admin = loaded
                                        adminSection = "overview"
                                        notice = "Signed in to portfolio administration."
                                    } catch (error: Exception) {
                                        loginError = error.message ?: "Sign in failed."
                                    } finally {
                                        busy = false
                                    }
                                }
                            }
                        )
                    } else {
                        AdminContent(
                            admin = adminState,
                            section = adminSection,
                            refreshing = refreshing,
                            onSectionChange = { adminSection = it },
                            onRefresh = ::refresh,
                            onLogout = {
                                adminPassword = null
                                admin = null
                                loginPassword = ""
                                adminSection = "overview"
                                tab = "home"
                                notice = "Signed out."
                            },
                            onEditSettings = { next -> saveSettings(next, secret) },
                            onChooseHeadshot = {
                                pendingUpload = UploadTarget("headshot")
                                imagePicker.launch("image/*")
                            },
                            onChooseVideo = {
                                pendingUpload = UploadTarget("video")
                                documentPicker.launch(arrayOf("video/*"))
                            },
                            onRemoveVideo = {
                                confirm("Remove introduction video", "Remove the uploaded introduction video?", action = {
                                    val next = adminState.settings.copyJson()
                                        .put("videoFileId", JSONObject.NULL)
                                        .put("videoEmbedUrl", "")
                                    PortfolioApi.send("PUT", "/api/admin/settings", next, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                    notice = "Introduction video removed."
                                })
                            },
                            onAddService = {
                                openEditor(
                                    "Add service",
                                    listOf(InputField("title", "Service title"), InputField("outcome", "Outcome", true), InputField("icon", "Icon: mail, calendar, plane, notes, search, folder")),
                                    mapOf("title" to "", "outcome" to "", "icon" to "folder")
                                ) { values ->
                                    val body = JSONObject()
                                        .put("title", values["title"].orEmpty())
                                        .put("outcome", values["outcome"].orEmpty())
                                        .put("icon", values["icon"].orEmpty())
                                        .put("order", adminState.services.size)
                                    PortfolioApi.send("POST", "/api/admin/services", body, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onEditService = { service ->
                                openEditor("Edit service", serviceFields, service.toFieldMap(serviceFields)) { values ->
                                    val body = servicePayload(service, values)
                                    PortfolioApi.send("PUT", "/api/admin/services/${service.getString("_id")}", body, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onDeleteService = { service ->
                                confirm("Delete service", "Delete ${service.optString("title")}?", action = {
                                    PortfolioApi.send("DELETE", "/api/admin/services/${service.getString("_id")}", null, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                })
                            },
                            onMoveService = { service, direction ->
                                perform("Services reordered.") {
                                    reorder(adminState.services, service, direction, "/api/admin/services/reorder", secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onAddProject = {
                                openEditor("Add project", projectFields, mapOf("title" to "", "problem" to "", "whatIDid" to "", "result" to "")) { values ->
                                    val body = projectPayload(JSONObject(), values, order = adminState.projects.size)
                                    PortfolioApi.send("POST", "/api/admin/projects", body, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onEditProject = { project ->
                                openEditor("Edit project", projectFields, project.toFieldMap(projectFields)) { values ->
                                    PortfolioApi.send(
                                        "PUT",
                                        "/api/admin/projects/${project.getString("_id")}",
                                        projectPayload(project, values),
                                        secret
                                    )
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onUploadProjectFile = { project, field ->
                                pendingUpload = UploadTarget("project", project.optString("_id"), field)
                                if (field == "thumbnailFileId") imagePicker.launch("image/*")
                                else documentPicker.launch(arrayOf("application/pdf"))
                            },
                            onToggleProject = { project ->
                                perform(if (project.optBoolean("visible")) "Project unpublished." else "Project published.") {
                                    PortfolioApi.send(
                                        "PUT",
                                        "/api/admin/projects/${project.getString("_id")}",
                                        projectPayload(project, visible = !project.optBoolean("visible")),
                                        secret
                                    )
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onMoveProject = { project, direction ->
                                perform("Projects reordered.") {
                                    reorder(adminState.projects, project, direction, "/api/admin/projects/reorder", secret)
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onDeleteProject = { project ->
                                confirm("Delete project", "Delete ${project.optString("title")} and its uploaded files?", action = {
                                    PortfolioApi.send("DELETE", "/api/admin/projects/${project.getString("_id")}", null, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                })
                            },
                            onAddTestimonial = {
                                openEditor(
                                    "Add testimonial",
                                    testimonialFields,
                                    mapOf("quote" to "", "name" to "", "role" to "")
                                ) { values ->
                                    PortfolioApi.send("POST", "/api/admin/testimonials", testimonialPayload(JSONObject(), values, false), secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onEditTestimonial = { testimonial ->
                                openEditor("Edit testimonial", testimonialFields, testimonial.toFieldMap(testimonialFields)) { values ->
                                    PortfolioApi.send(
                                        "PUT",
                                        "/api/admin/testimonials/${testimonial.getString("_id")}",
                                        testimonialPayload(testimonial, values),
                                        secret
                                    )
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onToggleTestimonial = { testimonial ->
                                perform(if (testimonial.optBoolean("approved")) "Testimonial hidden." else "Testimonial published.") {
                                    PortfolioApi.send(
                                        "PUT",
                                        "/api/admin/testimonials/${testimonial.getString("_id")}",
                                        testimonialPayload(testimonial, emptyMap(), !testimonial.optBoolean("approved")),
                                        secret
                                    )
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onDeleteTestimonial = { testimonial ->
                                confirm("Delete testimonial", "Delete the testimonial from ${testimonial.optString("name")}?", action = {
                                    PortfolioApi.send("DELETE", "/api/admin/testimonials/${testimonial.getString("_id")}", null, secret)
                                    refreshPublic()
                                    admin = refreshAdmin(secret)
                                })
                            },
                            onSetMessageRead = { message, read ->
                                perform(if (read) "Message marked read." else "Message marked unread.") {
                                    PortfolioApi.send(
                                        "PATCH",
                                        "/api/admin/messages/${message.getString("_id")}",
                                        JSONObject().put("read", read),
                                        secret
                                    )
                                    admin = refreshAdmin(secret)
                                }
                            },
                            onDeleteMessage = { message ->
                                confirm("Delete message", "Delete the message from ${message.optString("name")}?", action = {
                                    PortfolioApi.send("DELETE", "/api/admin/messages/${message.getString("_id")}", null, secret)
                                    admin = refreshAdmin(secret)
                                })
                            },
                            onRefreshStorage = {
                                perform("Storage usage refreshed.") { admin = refreshAdmin(secret) }
                            },
                            onCleanupStorage = {
                                confirm("Clean up pending uploads", "Remove old files that are not attached to any content?", action = {
                                    val result = PortfolioApi.send("POST", "/api/admin/files/cleanup", JSONObject(), secret)
                                    val removed = result.optJSONObject("cleanup")?.optInt("deletedCount", 0) ?: 0
                                    notice = "Storage cleanup complete. Removed $removed file(s)."
                                    admin = refreshAdmin(secret)
                                })
                            },
                            onChangePassword = {
                                openEditor(
                                    "Change admin password",
                                    listOf(
                                        InputField("currentPassword", "Current password", secret = true),
                                        InputField("newPassword", "New password (at least 12 characters)", secret = true)
                                    ),
                                    mapOf("currentPassword" to "", "newPassword" to "")
                                ) { values ->
                                    PortfolioApi.send(
                                        "PUT",
                                        "/api/admin/password",
                                        JSONObject()
                                            .put("currentPassword", values["currentPassword"].orEmpty())
                                            .put("newPassword", values["newPassword"].orEmpty()),
                                        secret
                                    )
                                    adminPassword = null
                                    admin = null
                                    loginPassword = ""
                                    adminSection = "overview"
                                    notice = "Password updated. Sign in again with your new password."
                                }
                            }
                        )
                    }
                }
            }
        }
    }

    editor?.let { current ->
        EditDialog(
            state = current,
            busy = busy,
            onDismiss = { if (!busy) editor = null },
            onSave = { values ->
                perform {
                    current.save(values)
                    editor = null
                }
            }
        )
    }

    confirmation?.let { current ->
        AlertDialog(
            onDismissRequest = { confirmation = null },
            title = { Text(current.title) },
            text = { Text(current.message) },
            confirmButton = {
                Button(onClick = {
                    confirmation = null
                    perform { current.action() }
                }) { Text("Confirm") }
            },
            dismissButton = { TextButton(onClick = { confirmation = null }) { Text("Cancel") } }
        )
    }

    if (availableUpdate != null && !showUpdateScreen && !downloadingUpdate) {
        availableUpdate?.let { update ->
            AlertDialog(
                onDismissRequest = { if (!update.forceUpdate) availableUpdate = null },
                title = { Text("Update Available (v${update.versionName})") },
                text = {
                    Text(
                        update.releaseNotes.ifBlank { "A new version of Jones Portfolio is available. Update now to get the latest features." },
                        color = Ink,
                        style = MaterialTheme.typography.bodyMedium
                    )
                },
                confirmButton = {
                    Button(
                        onClick = {
                            showUpdateScreen = true
                            startUpdateDownload(update)
                        }
                    ) {
                        Text("Update Now")
                    }
                },
                dismissButton = if (!update.forceUpdate) {
                    {
                        TextButton(onClick = { availableUpdate = null }) {
                            Text("Later")
                        }
                    }
                } else null
            )
        }
    }
}

@Composable
private fun UpdatePage(
    update: AppUpdateInfo,
    downloading: Boolean,
    progress: Float,
    bytesDownloaded: Long,
    totalBytes: Long,
    error: String,
    onStartDownload: () -> Unit,
    onDismiss: () -> Unit,
    onInstallLocalFile: () -> Unit,
    hasDownloadedFile: Boolean
) {
    val formatMb = { bytes: Long -> String.format(java.util.Locale.US, "%.1f MB", bytes.toDouble() / (1024 * 1024)) }

    Box(
        modifier = Modifier.fillMaxSize().background(Wash),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp)
                .background(White, RoundedCornerShape(12.dp))
                .border(1.dp, Line, RoundedCornerShape(12.dp))
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Surface(
                color = Teal,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.size(64.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text("J", color = White, style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.ExtraBold)
                }
            }

            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    "UPDATE AVAILABLE",
                    color = TealDark,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    "Jones Portfolio v${update.versionName}",
                    color = Ink,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.ExtraBold,
                    modifier = Modifier.padding(top = 2.dp)
                )
                Text(
                    "Current version: v${BuildConfig.VERSION_NAME}",
                    color = Muted,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 2.dp)
                )
            }

            Surface(
                color = Wash,
                shape = RoundedCornerShape(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        "WHAT'S NEW IN V${update.versionName}",
                        color = Ink,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        update.releaseNotes.ifBlank { "New features, performance enhancements, and bug fixes." },
                        color = Muted,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(top = 6.dp)
                    )
                }
            }

            if (downloading || progress > 0f || hasDownloadedFile || error.isNotBlank()) {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            when {
                                error.isNotBlank() -> "Download Failed"
                                hasDownloadedFile -> "Ready to Install"
                                downloading -> "Downloading Update..."
                                else -> "Update Ready"
                            },
                            color = if (error.isNotBlank()) Danger else Ink,
                            fontWeight = FontWeight.Bold,
                            style = MaterialTheme.typography.bodySmall
                        )
                        if (downloading && totalBytes > 0) {
                            Text(
                                "${(progress * 100).toInt()}%",
                                color = TealDark,
                                fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.bodySmall
                            )
                        }
                    }

                    if (downloading) {
                        androidx.compose.material3.LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxWidth().height(8.dp),
                            color = Teal,
                            trackColor = Line
                        )
                        if (totalBytes > 0) {
                            Text(
                                "${formatMb(bytesDownloaded)} / ${formatMb(totalBytes)}",
                                color = Muted,
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.align(Alignment.End)
                            )
                        }
                    } else if (hasDownloadedFile) {
                        androidx.compose.material3.LinearProgressIndicator(
                            progress = { 1f },
                            modifier = Modifier.fillMaxWidth().height(8.dp),
                            color = Success,
                            trackColor = Line
                        )
                    }

                    if (error.isNotBlank()) {
                        Text(
                            error,
                            color = Danger,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(top = 4.dp)
                        )
                    }
                }
            }

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (hasDownloadedFile) {
                    Button(
                        onClick = onInstallLocalFile,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Success, contentColor = White)
                    ) {
                        Text("Install Update Now", fontWeight = FontWeight.Bold)
                    }
                } else {
                    Button(
                        onClick = onStartDownload,
                        enabled = !downloading && update.apkUrl.isNotBlank(),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        shape = RoundedCornerShape(6.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Teal, contentColor = White)
                    ) {
                        Text(
                            when {
                                downloading -> "Downloading (${(progress * 100).toInt()}%)..."
                                error.isNotBlank() -> "Retry Download"
                                else -> "Download & Install Update"
                            },
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                if (!update.forceUpdate && !downloading) {
                    OutlinedButton(
                        onClick = onDismiss,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                        shape = RoundedCornerShape(6.dp)
                    ) {
                        Text("Not Now")
                    }
                }
            }
        }
    }
}

@Composable
private fun LinearBusyIndicator() {
    androidx.compose.material3.LinearProgressIndicator(
        modifier = Modifier.fillMaxWidth(),
        color = Teal,
        trackColor = Wash
    )
}

@Composable
private fun PublicHome(
    content: JSONObject?,
    listState: LazyListState,
    onContact: () -> Unit,
    onAdmin: () -> Unit,
    onProjects: () -> Unit,
    onOpenLink: (String) -> Unit,
    onOpenPdf: (String) -> Unit,
    onRefresh: () -> Unit,
    refreshing: Boolean
) {
    val settings = content?.optJSONObject("settings") ?: JSONObject()
    val services = content?.optJSONArray("services").objects()
    val projects = content?.optJSONArray("projects").objects()
    val tools = getDisplayedTools(settings.optJSONArray("tools").strings())
    val headshot = settings.optString("headshotFileId").takeIf { it.isNotBlank() && it != "null" }
        ?.let { "${BuildConfig.API_BASE_URL}/api/files/$it" }
    val phone = settings.optString("phone")
    val email = settings.optString("email")
    val whatsapp = settings.optString("whatsapp")
    val availability = settings.optJSONObject("availability") ?: JSONObject()
    val videoFileId = settings.optString("videoFileId").takeIf { it.isNotBlank() && it != "null" }
    val videoUrl = videoFileId?.let { "${BuildConfig.API_BASE_URL}/api/files/$it" }
        ?: settings.optString("videoEmbedUrl").takeIf { isConfigured(it) }

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(bottom = 24.dp)
    ) {
        item(key = "introduction") {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 19.dp, vertical = 36.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    settings.optString("name", "Executive virtual assistant"),
                    color = Ink,
                    style = MaterialTheme.typography.headlineLarge,
                    fontWeight = FontWeight.ExtraBold
                )
                Text(settings.optString("positioning"), color = Muted, style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = {
                            if (isConfigured(phone)) onOpenLink("tel:${phone.filter { it.isDigit() || it == '+' }}")
                            else onContact()
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                        shape = RoundedCornerShape(4.dp)
                    ) { Text("Call me") }
                    OutlinedButton(
                        onClick = {
                            if (isConfigured(email)) onOpenLink("mailto:$email") else onContact()
                        },
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                        shape = RoundedCornerShape(4.dp)
                    ) { Text("Email me") }
                }
                Text(
                    "${java.time.LocalTime.now(java.time.ZoneId.of("Africa/Nairobi")).toString().take(5)} in Nairobi (UTC+3)\nAvailable ${availability.optString("hours", "by arrangement")}, overlapping with ${availability.optString("overlap", "your time zone")}.",
                    color = TealDark,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 2.dp)
                )
                if (headshot != null) {
                    AsyncImage(
                        model = headshot,
                        contentDescription = "Profile photo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.widthIn(max = 300.dp).fillMaxWidth().aspectRatio(4f / 5f)
                    )
                } else {
                    Box(
                        modifier = Modifier.widthIn(max = 300.dp).fillMaxWidth().aspectRatio(4f / 5f)
                            .background(Color(0xFFE6ECE8)),
                        contentAlignment = Alignment.Center
                    ) {
                        Text("Portrait", color = Teal, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
        item(key = "introduction-video") {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 19.dp, vertical = 10.dp)) {
                Box(
                    modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                        .background(Ink, RoundedCornerShape(6.dp))
                        .clickable(enabled = videoUrl != null) { onOpenLink(videoUrl.orEmpty()) },
                    contentAlignment = Alignment.Center
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            modifier = Modifier.size(52.dp).border(1.dp, Color(0xFFD5E0DC), RoundedCornerShape(50)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("▶", color = White)
                        }
                        Text("Meet me in 60 seconds", color = White, fontWeight = FontWeight.SemiBold)
                    }
                }
                Text("Meet me in 60 seconds.", color = Muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.fillMaxWidth().padding(top = 10.dp))
            }
        }
        item(key = "about") {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 19.dp, vertical = 42.dp)) {
                Text("About me", color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                Text(settings.optString("about"), color = Muted, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(top = 14.dp))
            }
        }
        item(key = "skills") {
            Column(modifier = Modifier.fillMaxWidth().background(Wash).padding(horizontal = 19.dp, vertical = 38.dp)) {
                Text("Key skills", color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                Text("Core capabilities across the services I offer.", color = Muted, modifier = Modifier.padding(top = 4.dp, bottom = 20.dp))
                services.forEach { service ->
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(bottom = 9.dp).background(White),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(Modifier.width(3.dp).heightIn(min = 48.dp).background(Teal))
                        Text(service.optString("title"), color = Ink, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp))
                    }
                }
            }
        }
        item(key = "services") {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 19.dp, vertical = 40.dp)) {
                Text("Services I offer", color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                Text("Practical support that keeps the details moving.", color = Muted, modifier = Modifier.padding(top = 4.dp, bottom = 20.dp))
                services.forEach { service ->
                    CardBlock(modifier = Modifier.padding(bottom = 12.dp)) {
                        Row(verticalAlignment = Alignment.Top) {
                            ServiceGlyph(service.optString("icon"))
                            Column(modifier = Modifier.padding(start = 14.dp)) {
                                Text(service.optString("title"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = Ink)
                                Text(service.optString("outcome"), color = Muted, modifier = Modifier.padding(top = 6.dp))
                            }
                        }
                    }
                }
            }
        }
        item(key = "projects") {
            Column(modifier = Modifier.fillMaxWidth().background(Wash).padding(horizontal = 19.dp, vertical = 40.dp)) {
                Text("Sample projects", color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                Text("Every example uses made-up people and companies. These are sample projects, not client work.", color = Muted, modifier = Modifier.padding(top = 4.dp, bottom = 20.dp))
                if (projects.isEmpty()) {
                    Text("Project samples are being prepared and will appear here soon.", color = Muted)
                } else {
                    projects.forEach { project ->
                        PublicProjectCard(project, onOpenPdf)
                    }
                }
                OutlinedButton(
                    onClick = onProjects,
                    modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                    shape = RoundedCornerShape(4.dp)
                ) { Text("See all projects") }
            }
        }
        item(key = "tools") {
            Column(modifier = Modifier.fillMaxWidth().background(Wash).padding(horizontal = 19.dp, vertical = 38.dp)) {
                Text("Tools I use", color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(bottom = 20.dp))
                ToolIconGrid(tools)
            }
        }
        item(key = "contact") {
            Column(modifier = Modifier.fillMaxWidth().background(Color(0xFFE8EFEB)).padding(horizontal = 19.dp, vertical = 38.dp)) {
                Text("Get in touch", color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(bottom = 20.dp))
                ContactCard("Phone", phone, "Call", "phone", isConfigured(phone), {
                    onOpenLink("tel:${phone.filter { it.isDigit() || it == '+' }}")
                })
                Spacer(Modifier.height(12.dp))
                ContactCard("WhatsApp", whatsapp, "Message", "whatsapp", isConfigured(whatsapp), {
                    onOpenLink("https://wa.me/${whatsapp.filter(Char::isDigit)}")
                })
                Spacer(Modifier.height(12.dp))
                ContactCard("Email", email, "Email", "email", isConfigured(email), {
                    onOpenLink("mailto:$email")
                })
            }
        }
        item(key = "footer") {
            Column(
                modifier = Modifier.fillMaxWidth().background(Ink).padding(horizontal = 12.dp, vertical = 18.dp)
            ) {
                Text(
                    "© ${java.time.Year.now().value} ${settings.optString("name", "Executive Virtual Assistant")}",
                    color = Color(0xFFE9F0ED),
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 4.dp)
                )
                Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    FooterLink("Email", Modifier.weight(1f)) {
                        if (isConfigured(email)) onOpenLink("mailto:$email") else onContact()
                    }
                    FooterLink("Projects", Modifier.weight(1f), onClick = onProjects)
                    FooterLink("Contact", Modifier.weight(1f), onClick = onContact)
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    FooterLink("Admin", onClick = onAdmin)
                    FooterLink(
                        if (refreshing) "Refreshing…" else "Refresh",
                        onClick = onRefresh,
                        enabled = !refreshing
                    )
                }
            }
        }
    }
}

@Composable
private fun FooterLink(label: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier,
        colors = ButtonDefaults.textButtonColors(contentColor = Color(0xFFE9F0ED))
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
private fun ServiceGlyph(icon: String) {
    Surface(color = Wash, shape = RoundedCornerShape(4.dp), modifier = Modifier.size(42.dp)) {
        Box(contentAlignment = Alignment.Center) {
            Canvas(Modifier.size(24.dp)) {
                val left = size.width * 0.12f
                val right = size.width * 0.88f
                val top = size.height * 0.18f
                val bottom = size.height * 0.82f
                val stroke = size.minDimension * 0.075f
                val style = Stroke(width = stroke)
                when (icon) {
                    "mail" -> {
                        drawRect(Teal, androidx.compose.ui.geometry.Offset(left, top + 2), androidx.compose.ui.geometry.Size(right - left, bottom - top - 2), style = style)
                        drawLine(Teal, androidx.compose.ui.geometry.Offset(left, top + 2), androidx.compose.ui.geometry.Offset(size.width / 2, size.height * 0.58f), stroke)
                        drawLine(Teal, androidx.compose.ui.geometry.Offset(right, top + 2), androidx.compose.ui.geometry.Offset(size.width / 2, size.height * 0.58f), stroke)
                    }
                    "calendar" -> {
                        drawRoundRect(Teal, androidx.compose.ui.geometry.Offset(left, top + 2), androidx.compose.ui.geometry.Size(right - left, bottom - top - 2), CornerRadius(2.dp.toPx()), style = style)
                        drawLine(Teal, androidx.compose.ui.geometry.Offset(left, size.height * 0.43f), androidx.compose.ui.geometry.Offset(right, size.height * 0.43f), stroke)
                        drawLine(Teal, androidx.compose.ui.geometry.Offset(size.width * 0.34f, top), androidx.compose.ui.geometry.Offset(size.width * 0.34f, size.height * 0.32f), stroke)
                        drawLine(Teal, androidx.compose.ui.geometry.Offset(size.width * 0.66f, top), androidx.compose.ui.geometry.Offset(size.width * 0.66f, size.height * 0.32f), stroke)
                    }
                    "plane" -> {
                        val path = Path().apply {
                            moveTo(size.width * 0.08f, size.height * 0.52f)
                            lineTo(size.width * 0.92f, size.height * 0.12f)
                            lineTo(size.width * 0.68f, size.height * 0.9f)
                            lineTo(size.width * 0.49f, size.height * 0.58f)
                            close()
                            moveTo(size.width * 0.49f, size.height * 0.58f)
                            lineTo(size.width * 0.92f, size.height * 0.12f)
                        }
                        drawPath(path, Teal, style = style)
                    }
                    "notes" -> {
                        drawRoundRect(Teal, androidx.compose.ui.geometry.Offset(left, top), androidx.compose.ui.geometry.Size(right - left, bottom - top), CornerRadius(1.dp.toPx()), style = style)
                        listOf(.4f, .56f, .72f).forEach { y ->
                            drawLine(Teal, androidx.compose.ui.geometry.Offset(size.width * .32f, size.height * y), androidx.compose.ui.geometry.Offset(size.width * .72f, size.height * y), stroke)
                        }
                    }
                    "search" -> {
                        drawCircle(Teal, size.minDimension * .27f, androidx.compose.ui.geometry.Offset(size.width * .43f, size.height * .42f), style = style)
                        drawLine(Teal, androidx.compose.ui.geometry.Offset(size.width * .63f, size.height * .63f), androidx.compose.ui.geometry.Offset(size.width * .9f, size.height * .9f), stroke)
                    }
                    else -> {
                        val folder = Path().apply {
                            moveTo(left, size.height * .32f)
                            lineTo(size.width * .4f, size.height * .32f)
                            lineTo(size.width * .5f, size.height * .43f)
                            lineTo(right, size.height * .43f)
                            lineTo(right, bottom)
                            lineTo(left, bottom)
                            close()
                        }
                        drawPath(folder, Teal, style = style)
                    }
                }
            }
        }
    }
}

@Composable
private fun ToolBrandIcon(tool: String, imageLoader: ImageLoader) {
    val key = tool.trim().lowercase()
    val asset = toolIconAssets[key]
    if (asset != null) {
        AsyncImage(
            model = "https://booom-gang.github.io/jones-portfolio/tool-icons/$asset",
            imageLoader = imageLoader,
            contentDescription = tool,
            contentScale = ContentScale.Fit,
            modifier = Modifier.size(24.dp)
        )
    } else {
        val brandColor = toolFallbackColor(tool)
        Surface(
            color = brandColor.copy(alpha = 0.12f),
            shape = RoundedCornerShape(4.dp),
            modifier = Modifier.size(24.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(
                    tool.trim().take(1).uppercase(),
                    color = brandColor,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
private fun ToolIconGrid(tools: List<String>) {
    val context = LocalContext.current
    val imageLoader = remember(context) {
        ImageLoader.Builder(context)
            .components { add(SvgDecoder.Factory()) }
            .build()
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        tools.chunked(2).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                row.forEach { tool ->
                    Surface(
                        color = White,
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.weight(1f).heightIn(min = 52.dp).border(1.dp, Line, RoundedCornerShape(6.dp))
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            ToolBrandIcon(tool = tool, imageLoader = imageLoader)
                            Text(
                                text = tool,
                                color = Ink,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Bold,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }
                }
                if (row.size < 2) {
                    Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun ContactIcon(kind: String) {
    Surface(
        color = Color(0xFFE3EFEA),
        shape = RoundedCornerShape(6.dp),
        modifier = Modifier.size(42.dp)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Canvas(Modifier.size(22.dp)) {
                val strokeWidth = size.minDimension * 0.085f
                val strokeStyle = Stroke(width = strokeWidth)
                when (kind.lowercase()) {
                    "phone" -> {
                        val path = Path().apply {
                            moveTo(size.width * 0.22f, size.height * 0.28f)
                            cubicTo(size.width * 0.22f, size.height * 0.18f, size.width * 0.32f, size.height * 0.14f, size.width * 0.42f, size.height * 0.14f)
                            lineTo(size.width * 0.46f, size.height * 0.36f)
                            lineTo(size.width * 0.36f, size.height * 0.46f)
                            cubicTo(size.width * 0.44f, size.height * 0.60f, size.width * 0.58f, size.height * 0.74f, size.width * 0.72f, size.height * 0.82f)
                            lineTo(size.width * 0.82f, size.height * 0.72f)
                            lineTo(size.width * 1.04f, size.height * 0.76f)
                            cubicTo(size.width * 1.04f, size.height * 0.90f, size.width * 0.88f, size.height * 0.96f, size.width * 0.78f, size.height * 0.96f)
                            cubicTo(size.width * 0.42f, size.height * 0.96f, size.width * 0.14f, size.height * 0.68f, size.width * 0.14f, size.height * 0.32f)
                            close()
                        }
                        drawPath(path, Teal, style = strokeStyle)
                    }
                    "whatsapp" -> {
                        val center = Offset(size.width * 0.52f, size.height * 0.45f)
                        val radius = size.width * 0.38f
                        drawCircle(Teal, radius = radius, center = center, style = strokeStyle)
                        val tail = Path().apply {
                            moveTo(size.width * 0.28f, size.height * 0.72f)
                            lineTo(size.width * 0.14f, size.height * 0.90f)
                            lineTo(size.width * 0.38f, size.height * 0.82f)
                        }
                        drawPath(tail, Teal, style = strokeStyle)
                        val phone = Path().apply {
                            moveTo(size.width * 0.38f, size.height * 0.40f)
                            cubicTo(size.width * 0.42f, size.height * 0.54f, size.width * 0.54f, size.height * 0.66f, size.width * 0.68f, size.height * 0.70f)
                        }
                        drawPath(phone, Teal, style = strokeStyle)
                    }
                    "email", "mail" -> {
                        val left = size.width * 0.12f
                        val right = size.width * 0.88f
                        val top = size.height * 0.22f
                        val bottom = size.height * 0.78f
                        drawRoundRect(
                            Teal,
                            topLeft = Offset(left, top),
                            size = Size(right - left, bottom - top),
                            cornerRadius = CornerRadius(2.dp.toPx()),
                            style = strokeStyle
                        )
                        val flap = Path().apply {
                            moveTo(left, top)
                            lineTo(size.width * 0.5f, size.height * 0.52f)
                            lineTo(right, top)
                        }
                        drawPath(flap, Teal, style = strokeStyle)
                    }
                }
            }
        }
    }
}

@Composable
private fun ContactCard(
    title: String,
    value: String,
    action: String,
    kind: String,
    available: Boolean,
    onClick: () -> Unit
) {
    CardBlock {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ContactIcon(kind)
            Column {
                Text(title, color = Ink, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                Text(
                    if (available) value else "Contact details not set",
                    color = if (available) TealDark else Muted,
                    style = MaterialTheme.typography.bodyMedium,
                    textDecoration = if (available) TextDecoration.Underline else TextDecoration.None,
                    modifier = Modifier.padding(top = 2.dp)
                )
            }
            Button(
                onClick = onClick,
                enabled = available,
                modifier = Modifier.fillMaxWidth().padding(top = 6.dp).heightIn(min = 46.dp),
                shape = RoundedCornerShape(4.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Teal, contentColor = White)
            ) {
                Text("$action ↗", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

private data class RenderedPdfPage(val pageCount: Int, val bitmap: Bitmap)

@Composable
private fun PdfReader(file: File) {
    var pageCount by remember(file) { mutableStateOf(0) }
    var currentPage by remember(file) { mutableStateOf(0) }
    var pageBitmap by remember(file) { mutableStateOf<Bitmap?>(null) }
    var loading by remember(file) { mutableStateOf(true) }
    var readerError by remember(file) { mutableStateOf("") }

    LaunchedEffect(file, currentPage) {
        loading = true
        readerError = ""
        try {
            val rendered = withContext(Dispatchers.IO) { renderPdfPage(file, currentPage) }
            pageBitmap = rendered.bitmap
            pageCount = rendered.pageCount
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            readerError = error.message ?: "This PDF could not be displayed."
        } finally {
            loading = false
        }
    }

    DisposableEffect(file) {
        onDispose { pageBitmap?.recycle() }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().background(White).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedButton(
                enabled = !loading && currentPage > 0,
                onClick = { currentPage-- }
            ) { Text("Previous") }
            Text(
                if (pageCount > 0) "Page ${currentPage + 1} of $pageCount" else "Loading PDF",
                modifier = Modifier.weight(1f),
                color = Ink,
                textAlign = TextAlign.Center,
                style = MaterialTheme.typography.bodyMedium
            )
            OutlinedButton(
                enabled = !loading && currentPage + 1 < pageCount,
                onClick = { currentPage++ }
            ) { Text("Next") }
        }
        Box(
            modifier = Modifier.fillMaxSize().background(Wash),
            contentAlignment = Alignment.Center
        ) {
            when {
                readerError.isNotBlank() -> Text(
                    readerError,
                    color = Danger,
                    modifier = Modifier.padding(24.dp),
                    textAlign = TextAlign.Center
                )
                pageBitmap != null -> Box(
                    modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                    contentAlignment = Alignment.TopCenter
                ) {
                    Image(
                        bitmap = pageBitmap!!.asImageBitmap(),
                        contentDescription = "PDF page ${currentPage + 1}",
                        modifier = Modifier.fillMaxWidth().padding(8.dp)
                    )
                }
                loading -> CircularProgressIndicator(color = Teal)
            }
        }
    }
}

private fun renderPdfPage(file: File, pageIndex: Int): RenderedPdfPage {
    val descriptor = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    val renderer = try {
        PdfRenderer(descriptor)
    } catch (error: Exception) {
        descriptor.close()
        throw error
    }
    try {
        val count = renderer.pageCount
        if (count == 0) throw IOException("This PDF has no pages.")
        val page = renderer.openPage(pageIndex.coerceIn(0, count - 1))
        try {
            val scale = minOf(1f, 1800f / page.width, 2400f / page.height)
            val width = (page.width * scale).toInt().coerceAtLeast(1)
            val height = (page.height * scale).toInt().coerceAtLeast(1)
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            bitmap.eraseColor(android.graphics.Color.WHITE)
            try {
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            } catch (error: Exception) {
                bitmap.recycle()
                throw error
            }
            return RenderedPdfPage(count, bitmap)
        } finally {
            page.close()
        }
    } finally {
        renderer.close()
    }
}

private val toolIconAssets = mapOf(
    "microsoft" to "microsoft.svg",
    "microsoft excel" to "microsoft-excel.svg",
    "excel" to "microsoft-excel.svg",
    "microsoft word" to "microsoft-word.svg",
    "word" to "microsoft-word.svg",
    "microsoft powerpoint" to "microsoft-powerpoint.svg",
    "powerpoint" to "microsoft-powerpoint.svg",
    "microsoft outlook" to "microsoft-outlook.svg",
    "outlook" to "microsoft-outlook.svg",
    "google calendar" to "google-calendar.svg",
    "calendar" to "google-calendar.svg",
    "google drive" to "google-drive.svg",
    "drive" to "google-drive.svg",
    "gmail" to "gmail.svg",
    "notion" to "notion.svg",
    "trello" to "trello.svg",
    "slack" to "slack.svg",
    "zoom" to "zoom.svg",
    "asana" to "asana.svg",
    "chatgpt" to "openai.svg",
    "openai" to "openai.svg",
    "loom" to "loom.svg",
    "whatsapp" to "whatsapp.svg"
)

private fun toolFallbackColor(tool: String): Color = when (tool.trim().lowercase()) {
    "google workspace" -> Color(0xFF4285F4)
    "calendly" -> Color(0xFF006BFF)
    "canva" -> Color(0xFF00C4CC)
    else -> Teal
}

@Composable
private fun PublicProjects(
    projects: List<JSONObject>,
    refreshing: Boolean,
    onRefresh: () -> Unit,
    onOpenPdf: (String) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item { SectionHeading("PORTFOLIO", "Project examples", "Sample work and fictional case studies showing how I organize, plan, and communicate.") }
        if (projects.isEmpty()) {
            item { CardBlock { Text("There are no published projects yet.", color = Muted) } }
        } else {
            items(projects, key = { it.optString("_id", it.optString("slug")) }) { project ->
                PublicProjectCard(project, onOpenPdf)
            }
        }
        item { OutlinedButton(onClick = onRefresh, modifier = Modifier.fillMaxWidth()) { Text(if (refreshing) "Refreshing..." else "Refresh projects") } }
    }
}

@Composable
private fun NetworkError(message: String, onRetry: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp),
        verticalArrangement = Arrangement.Center
    ) {
        CardBlock {
            Text("The portfolio could not be loaded", color = Ink, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge)
            Text(message.ifBlank { "Check your internet connection and try again." }, color = Muted, modifier = Modifier.padding(top = 6.dp))
            ActionButton("Try again", onClick = onRetry)
        }
    }
}

@Composable
private fun PublicProjectCard(
    project: JSONObject,
    onOpenPdf: (String) -> Unit
) {
    val thumbnailPath = project.optString("thumbnailUrl")
    val pdfPath = project.optString("pdfUrl")
    Card(
        modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp),
        colors = CardDefaults.cardColors(containerColor = White),
        shape = RoundedCornerShape(6.dp),
        border = BorderStroke(1.dp, Line),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Column {
            if (thumbnailPath.isNotBlank()) {
                AsyncImage(
                    model = absoluteApiUrl(thumbnailPath),
                    contentDescription = "${project.optString("title")} preview",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                )
            }
            Column(modifier = Modifier.fillMaxWidth().padding(18.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(color = Color(0xFFE3EFEA), shape = RoundedCornerShape(3.dp)) {
                        Text("Sample project", color = TealDark, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp))
                    }
                    Text("Fictional scenario", color = Muted, style = MaterialTheme.typography.labelSmall)
                }
                Text(project.optString("title"), color = Ink, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 12.dp))
                DetailRow("Problem", project.optString("problem"))
                DetailRow("What I did", project.optString("whatIDid"))
                DetailRow("Result", project.optString("result"))
                if (pdfPath.isNotBlank()) ActionButton("View full file", onClick = { onOpenPdf(absoluteApiUrl(pdfPath)) })
            }
        }
    }
}

@Composable
private fun AdminLogin(
    password: String,
    error: String,
    busy: Boolean,
    onPasswordChange: (String) -> Unit,
    onLogin: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(18.dp),
        verticalArrangement = Arrangement.Center
    ) {
        SectionHeading("SITE ADMINISTRATION", "Sign in", "Use the same admin password as the web editor.")
        CardBlock {
            AppTextField("Admin password", password, onPasswordChange, secret = true)
            if (error.isNotBlank()) Text(error, color = Danger, modifier = Modifier.padding(top = 8.dp))
            ActionButton(if (busy) "Signing in..." else "Sign in", enabled = !busy && password.isNotBlank(), onClick = onLogin)
        }
    }
}

@Composable
private fun AdminContent(
    admin: AdminData,
    section: String,
    refreshing: Boolean,
    onSectionChange: (String) -> Unit,
    onRefresh: () -> Unit,
    onLogout: () -> Unit,
    onEditSettings: (JSONObject) -> Unit,
    onChooseHeadshot: () -> Unit,
    onChooseVideo: () -> Unit,
    onRemoveVideo: () -> Unit,
    onAddService: () -> Unit,
    onEditService: (JSONObject) -> Unit,
    onDeleteService: (JSONObject) -> Unit,
    onMoveService: (JSONObject, Int) -> Unit,
    onAddProject: () -> Unit,
    onEditProject: (JSONObject) -> Unit,
    onUploadProjectFile: (JSONObject, String) -> Unit,
    onToggleProject: (JSONObject) -> Unit,
    onMoveProject: (JSONObject, Int) -> Unit,
    onDeleteProject: (JSONObject) -> Unit,
    onAddTestimonial: () -> Unit,
    onEditTestimonial: (JSONObject) -> Unit,
    onToggleTestimonial: (JSONObject) -> Unit,
    onDeleteTestimonial: (JSONObject) -> Unit,
    onSetMessageRead: (JSONObject, Boolean) -> Unit,
    onDeleteMessage: (JSONObject) -> Unit,
    onRefreshStorage: () -> Unit,
    onCleanupStorage: () -> Unit,
    onChangePassword: () -> Unit
) {
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp)
        ) {
            adminSections.forEach { (key, label) ->
                FilterChip(
                    selected = section == key,
                    onClick = { onSectionChange(key) },
                    label = { Text(label) }
                )
            }
        }
        when (section) {
            "overview" -> AdminOverview(admin, onSectionChange, onLogout, onRefresh, refreshing)
            "settings" -> SettingsEditor(
                settings = admin.settings,
                onSave = onEditSettings,
                onChooseHeadshot = onChooseHeadshot,
                onChooseVideo = onChooseVideo,
                onRemoveVideo = onRemoveVideo
            )
            "services" -> ServicesEditor(admin.services, onAddService, onEditService, onDeleteService, onMoveService)
            "projects" -> ProjectsEditor(admin.projects, onAddProject, onEditProject, onUploadProjectFile, onToggleProject, onMoveProject, onDeleteProject)
            "testimonials" -> TestimonialsEditor(admin.testimonials, onAddTestimonial, onEditTestimonial, onToggleTestimonial, onDeleteTestimonial)
            "messages" -> MessagesEditor(admin.messages, onSetMessageRead, onDeleteMessage)
            "storage" -> StorageEditor(admin.storage, onRefreshStorage, onCleanupStorage)
            else -> AccountEditor(onChangePassword)
        }
    }
}

@Composable
private fun AdminOverview(
    admin: AdminData,
    onSectionChange: (String) -> Unit,
    onLogout: () -> Unit,
    onRefresh: () -> Unit,
    refreshing: Boolean
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item { SectionHeading("ADMINISTRATION", "Portfolio dashboard", "Manage the same live content shown on the website.") }
        item {
            val unread = admin.messages.count { !it.optBoolean("read") }
            listOf(
                Triple("Services", admin.services.size.toString(), "services"),
                Triple("Projects", admin.projects.size.toString(), "projects"),
                Triple("Testimonials", admin.testimonials.size.toString(), "testimonials"),
                Triple("Unread messages", unread.toString(), "messages")
            ).forEach { (label, amount, key) ->
                CardBlock(Modifier.clickable { onSectionChange(key) }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(amount, style = MaterialTheme.typography.headlineSmall, color = Teal, fontWeight = FontWeight.Bold, modifier = Modifier.width(55.dp))
                        Text(label, color = Ink, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        Text("›", color = Teal, style = MaterialTheme.typography.headlineSmall)
                    }
                }
            }
        }
        item {
            ActionButton(if (refreshing) "Refreshing..." else "Refresh admin data", onClick = onRefresh, outline = true)
            ActionButton("Sign out", onClick = onLogout, outline = true)
        }
    }
}

@Composable
private fun SettingsEditor(
    settings: JSONObject,
    onSave: (JSONObject) -> Unit,
    onChooseHeadshot: () -> Unit,
    onChooseVideo: () -> Unit,
    onRemoveVideo: () -> Unit
) {
    val settingsKey = settings.toString()
    var draft by remember(settingsKey) { mutableStateOf(settingsToFields(settings)) }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item { SectionHeading("SITE CONTENT", "Edit the portfolio", "These changes update the live website and Android app.") }
        item {
            CardBlock {
                Text("Profile media", color = Ink, fontWeight = FontWeight.Bold)
                ActionButton("Choose profile photo", outline = true, onClick = onChooseHeadshot)
                ActionButton("Upload introduction video", outline = true, onClick = onChooseVideo)
                AppTextField(
                    "Video link (YouTube, Vimeo, or Loom)",
                    draft["videoEmbedUrl"].orEmpty(),
                    { draft = draft + ("videoEmbedUrl" to it) }
                )
                if (settings.optString("videoFileId").isNotBlank() && settings.optString("videoFileId") != "null") {
                    ActionButton("Remove uploaded video", outline = true, onClick = onRemoveVideo)
                }
            }
        }
        item {
            CardBlock {
                siteFields.forEach { field ->
                    AppTextField(
                        field.label,
                        draft[field.key].orEmpty(),
                        { draft = draft + (field.key to it) },
                        multiline = field.multiline
                    )
                }
                ActionButton("Save all site content") {
                    val next = settingsFromFields(settings, draft)
                    if (draft["videoEmbedUrl"].orEmpty() != settings.optString("videoEmbedUrl")) {
                        next.put("videoFileId", JSONObject.NULL)
                    }
                    onSave(next)
                }
            }
        }
    }
}

@Composable
private fun ServicesEditor(
    services: List<JSONObject>,
    onAdd: () -> Unit,
    onEdit: (JSONObject) -> Unit,
    onDelete: (JSONObject) -> Unit,
    onMove: (JSONObject, Int) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            SectionHeading("ADMINISTRATION", "Services", "Add, edit, reorder, or remove service cards.")
            ActionButton("Add service", onClick = onAdd)
        }
        items(services, key = { it.optString("_id") }) { service ->
            val index = services.indexOfFirst { it.optString("_id") == service.optString("_id") }
            CardBlock {
                Text(service.optString("title"), color = Ink, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                Text(service.optString("outcome"), color = Muted, modifier = Modifier.padding(top = 4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(top = 7.dp)) {
                    SmallButton("Edit", onClick = { onEdit(service) })
                    SmallButton("Up", enabled = index > 0, onClick = { onMove(service, -1) })
                    SmallButton("Down", enabled = index < services.lastIndex, onClick = { onMove(service, 1) })
                    SmallButton("Delete", danger = true, onClick = { onDelete(service) })
                }
            }
        }
    }
}

@Composable
private fun ProjectsEditor(
    projects: List<JSONObject>,
    onAdd: () -> Unit,
    onEdit: (JSONObject) -> Unit,
    onUpload: (JSONObject, String) -> Unit,
    onToggle: (JSONObject) -> Unit,
    onMove: (JSONObject, Int) -> Unit,
    onDelete: (JSONObject) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            SectionHeading("ADMINISTRATION", "Projects", "Publishing requires a PDF and a thumbnail.")
            ActionButton("Add project", onClick = onAdd)
        }
        items(projects, key = { it.optString("_id") }) { project ->
            val index = projects.indexOfFirst { it.optString("_id") == project.optString("_id") }
            val ready = project.optString("pdfFileId").isNotBlank() && project.optString("pdfFileId") != "null"
                && project.optString("thumbnailFileId").isNotBlank() && project.optString("thumbnailFileId") != "null"
            CardBlock {
                Text(if (project.optBoolean("visible")) "PUBLISHED" else "DRAFT", color = if (project.optBoolean("visible")) Success else Amber, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                Text(project.optString("title"), color = Ink, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text(project.optString("problem"), color = Muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.padding(top = 7.dp)) {
                    SmallButton("Edit", onClick = { onEdit(project) })
                    SmallButton("PDF", onClick = { onUpload(project, "pdfFileId") })
                    SmallButton("Thumbnail", onClick = { onUpload(project, "thumbnailFileId") })
                }
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    SmallButton(if (project.optBoolean("visible")) "Unpublish" else "Publish", enabled = ready, onClick = { onToggle(project) })
                    SmallButton("Up", enabled = index > 0, onClick = { onMove(project, -1) })
                    SmallButton("Down", enabled = index < projects.lastIndex, onClick = { onMove(project, 1) })
                    SmallButton("Delete", danger = true, onClick = { onDelete(project) })
                }
            }
        }
    }
}

@Composable
private fun TestimonialsEditor(
    testimonials: List<JSONObject>,
    onAdd: () -> Unit,
    onEdit: (JSONObject) -> Unit,
    onToggle: (JSONObject) -> Unit,
    onDelete: (JSONObject) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            SectionHeading("ADMINISTRATION", "Testimonials", "Only publish genuine client feedback you have permission to share.")
            ActionButton("Add testimonial", onClick = onAdd)
        }
        items(testimonials, key = { it.optString("_id") }) { item ->
            CardBlock {
                Text("\"${item.optString("quote")}\"", color = Ink)
                Text("${item.optString("name")} · ${item.optString("role")}", color = Muted, modifier = Modifier.padding(top = 7.dp))
                Text(if (item.optBoolean("approved")) "PUBLISHED" else "HIDDEN", color = if (item.optBoolean("approved")) Success else Amber, style = MaterialTheme.typography.labelMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    SmallButton("Edit", onClick = { onEdit(item) })
                    SmallButton(if (item.optBoolean("approved")) "Hide" else "Publish", onClick = { onToggle(item) })
                    SmallButton("Delete", danger = true, onClick = { onDelete(item) })
                }
            }
        }
    }
}

@Composable
private fun MessagesEditor(
    messages: List<JSONObject>,
    onRead: (JSONObject, Boolean) -> Unit,
    onDelete: (JSONObject) -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item { SectionHeading("ADMINISTRATION", "Inbox", "Messages submitted through the public contact form.") }
        if (messages.isEmpty()) item { CardBlock { Text("No messages yet.", color = Muted) } }
        items(messages, key = { it.optString("_id") }) { message ->
            CardBlock {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(message.optString("name"), color = Ink, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(if (message.optBoolean("read")) "READ" else "NEW", color = if (message.optBoolean("read")) Success else Amber, style = MaterialTheme.typography.labelSmall)
                }
                Text(message.optString("email"), color = Muted, style = MaterialTheme.typography.bodySmall)
                Text(message.optString("message"), color = Ink, modifier = Modifier.padding(vertical = 7.dp))
                Text(message.optString("createdAt"), color = Muted, style = MaterialTheme.typography.labelSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    SmallButton(if (message.optBoolean("read")) "Mark unread" else "Mark read", onClick = { onRead(message, !message.optBoolean("read")) })
                    SmallButton("Delete", danger = true, onClick = { onDelete(message) })
                }
            }
        }
    }
}

@Composable
private fun StorageEditor(storageResponse: JSONObject, onRefresh: () -> Unit, onCleanup: () -> Unit) {
    val storage = storageResponse.optJSONObject("storage") ?: JSONObject()
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            SectionHeading("ADMINISTRATION", "Storage", "Private Cloudflare R2 storage used by project files and profile media.")
            CardBlock {
                DetailRow("Objects", storage.optString("fileCount", "0"))
                val bytes = storage.optLong("usedBytes", 0)
                DetailRow("Used", String.format("%.2f MB", bytes / (1024.0 * 1024.0)))
                DetailRow("Free-tier usage", String.format("%.1f%%", storage.optDouble("percentUsed", 0.0)))
                ActionButton("Refresh usage", outline = true, onClick = onRefresh)
                ActionButton("Clean up pending uploads", outline = true, onClick = onCleanup)
            }
        }
    }
}

@Composable
private fun AccountEditor(onChangePassword: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        SectionHeading("ADMINISTRATION", "Account", "Update the shared admin password.")
        CardBlock { ActionButton("Change admin password", onClick = onChangePassword) }
    }
}

@Composable
private fun EditDialog(
    state: EditDialogState,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSave: (Map<String, String>) -> Unit
) {
    var values by remember(state) { mutableStateOf(state.initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(state.title) },
        text = {
            Column(
                modifier = Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                state.fields.forEach { field ->
                    AppTextField(
                        field.label,
                        values[field.key].orEmpty(),
                        { values = values + (field.key to it) },
                        multiline = field.multiline,
                        secret = field.secret
                    )
                }
            }
        },
        confirmButton = {
            Button(enabled = !busy, onClick = { onSave(values) }) { Text(if (busy) "Saving..." else "Save") }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun SectionHeading(eyebrow: String, title: String, description: String = "") {
    Column(modifier = Modifier.padding(bottom = 2.dp)) {
        Eyebrow(eyebrow)
        Text(title, color = Ink, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
        if (description.isNotBlank()) Text(description, color = Muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text, color = Muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 4.dp))
}

@Composable
private fun ContentSection(eyebrow: String, title: String, content: @Composable ColumnScope.() -> Unit) {
    CardBlock {
        Eyebrow(eyebrow)
        Text(title, color = Ink, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 7.dp))
        content()
    }
}

@Composable
private fun Eyebrow(text: String) {
    Text(text, color = TealDark, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 5.dp))
}

@Composable
private fun CardBlock(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Card(
        modifier = modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = White),
        shape = RoundedCornerShape(6.dp),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), content = content)
    }
}

@Composable
private fun ActionButton(
    label: String,
    outline: Boolean = false,
    enabled: Boolean = true,
    onClick: () -> Unit
) {
    if (outline) {
        OutlinedButton(enabled = enabled, onClick = onClick, modifier = Modifier.fillMaxWidth().padding(top = 7.dp), shape = RoundedCornerShape(4.dp)) {
            Text(label)
        }
    } else {
        Button(enabled = enabled, onClick = onClick, modifier = Modifier.fillMaxWidth().padding(top = 7.dp), shape = RoundedCornerShape(4.dp)) {
            Text(label)
        }
    }
}

@Composable
private fun SmallButton(label: String, onClick: () -> Unit, enabled: Boolean = true, danger: Boolean = false) {
    TextButton(enabled = enabled, onClick = onClick) {
        Text(label, color = if (danger) Danger else TealDark, style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
private fun AppTextField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    multiline: Boolean = false,
    secret: Boolean = false
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        modifier = Modifier.fillMaxWidth(),
        minLines = if (multiline) 3 else 1,
        maxLines = if (multiline) 6 else 1,
        visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None
    )
}

@Composable
private fun DetailRow(label: String, value: String) {
    if (value.isBlank()) return
    Column(modifier = Modifier.padding(top = 7.dp)) {
        Text(label, color = Ink, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
        Text(value, color = Muted, style = MaterialTheme.typography.bodyMedium)
    }
}

private val serviceFields = listOf(
    InputField("title", "Service title"),
    InputField("outcome", "Outcome", multiline = true),
    InputField("icon", "Icon: mail, calendar, plane, notes, search, folder")
)

private val projectFields = listOf(
    InputField("title", "Project title"),
    InputField("problem", "Problem", multiline = true),
    InputField("whatIDid", "What I did", multiline = true),
    InputField("result", "Result", multiline = true)
)

private val testimonialFields = listOf(
    InputField("quote", "Genuine client quote", multiline = true),
    InputField("name", "Client name"),
    InputField("role", "Client role")
)

private fun settingsToFields(settings: JSONObject): Map<String, String> =
    siteFields.associate { field ->
        field.key to settings.getPath(field.key)
    } + ("videoEmbedUrl" to settings.optString("videoEmbedUrl"))

private fun settingsFromFields(settings: JSONObject, fields: Map<String, String>): JSONObject {
    val next = settings.copyJson()
    siteFields.forEach { field ->
        val value = fields[field.key].orEmpty()
        next.putPath(
            field.key,
            if (field.key in arraySettingPaths) JSONArray(            value.lines().map { it.trim() }.filter { it.isNotEmpty() }) else value
        )
    }
    next.put("videoEmbedUrl", fields["videoEmbedUrl"].orEmpty())
    return next
}

private fun servicePayload(service: JSONObject, values: Map<String, String>): JSONObject =
    JSONObject()
        .put("title", values["title"] ?: service.optString("title"))
        .put("outcome", values["outcome"] ?: service.optString("outcome"))
        .put("icon", values["icon"] ?: service.optString("icon", "folder"))
        .put("order", service.optInt("order", 0))

private fun projectPayload(
    project: JSONObject,
    values: Map<String, String> = emptyMap(),
    visible: Boolean = project.optBoolean("visible"),
    fileId: String? = null,
    fileField: String? = null,
    order: Int? = null
): JSONObject {
    val title = values["title"] ?: project.optString("title")
    val isNew = !project.has("_id")
    val payload = JSONObject()
        .put("slug", if (isNew) slugify(title) else project.optString("slug"))
        .put("title", title)
        .put("problem", values["problem"] ?: project.optString("problem"))
        .put("whatIDid", values["whatIDid"] ?: project.optString("whatIDid"))
        .put("result", values["result"] ?: project.optString("result"))
        .put("visible", visible)
        .put("order", project.optInt("order", order ?: 0))

    listOf("pdfFileId", "thumbnailFileId").forEach { field ->
        val value = if (fileField == field && fileId != null) fileId else project.optString(field)
        payload.put(field, if (value.isBlank() || value == "null") JSONObject.NULL else value)
    }
    return payload
}

private fun testimonialPayload(
    testimonial: JSONObject,
    values: Map<String, String>,
    approved: Boolean = testimonial.optBoolean("approved")
): JSONObject =
    JSONObject()
        .put("quote", values["quote"] ?: testimonial.optString("quote"))
        .put("name", values["name"] ?: testimonial.optString("name"))
        .put("role", values["role"] ?: testimonial.optString("role"))
        .put("approved", approved)

private suspend fun reorder(
    records: List<JSONObject>,
    record: JSONObject,
    direction: Int,
    endpoint: String,
    password: String
) {
    val list = records.toMutableList()
    val from = list.indexOfFirst { it.optString("_id") == record.optString("_id") }
    val to = from + direction
    if (from < 0 || to !in list.indices) return
    val item = list.removeAt(from)
    list.add(to, item)
    val ids = JSONArray()
    list.forEach { ids.put(it.optString("_id")) }
    PortfolioApi.send("PUT", endpoint, JSONObject().put("ids", ids), password)
}

private fun JSONObject.getPath(path: String): String {
    val parts = path.split(".")
    var value: Any? = this
    for (part in parts) value = (value as? JSONObject)?.opt(part)
    return when (value) {
        is JSONArray -> value.strings().joinToString("\n")
        JSONObject.NULL, null -> ""
        else -> value.toString()
    }
}

private fun JSONObject.putPath(path: String, value: Any) {
    val parts = path.split(".")
    var current = this
    parts.dropLast(1).forEach { part ->
        val child = current.optJSONObject(part) ?: JSONObject()
        current.put(part, child)
        current = child
    }
    current.put(parts.last(), value)
}

private fun JSONObject.copyJson(): JSONObject = JSONObject(toString())

private fun JSONObject.toFieldMap(fields: List<InputField>): Map<String, String> =
    fields.associate { it.key to optString(it.key) }

private fun JSONArray?.objects(): List<JSONObject> {
    if (this == null) return emptyList()
    return (0 until length()).mapNotNull { optJSONObject(it) }
}

private fun JSONArray?.strings(): List<String> {
    if (this == null) return emptyList()
    return (0 until length()).mapNotNull { optString(it).takeIf(String::isNotBlank) }
}

private val microsoftAppTools = listOf("Microsoft Excel", "Microsoft Word", "Microsoft PowerPoint", "Microsoft Outlook")

private fun getDisplayedTools(tools: List<String>): List<String> {
    val expanded = ArrayList<String>()
    for (tool in tools) {
        val name = tool.trim().lowercase()
        if (name == "microsoft 365" || name == "office 365") {
            expanded.addAll(microsoftAppTools)
        } else {
            expanded.add(tool)
        }
    }
    val result = ArrayList<String>()
    val seen = HashSet<String>()
    for (tool in expanded) {
        val name = tool.trim().lowercase()
        if (name.isNotEmpty() && seen.add(name)) {
            result.add(tool)
        }
    }
    return result
}

private fun slugify(value: String): String {
    val clean = value.lowercase().trim().replace(Regex("[^a-z0-9]+"), "-").trim('-')
    return clean.ifBlank { "project-${System.currentTimeMillis()}" }
}

private fun isConfigured(value: String): Boolean = value.isNotBlank() && !value.startsWith("[")

private fun absoluteApiUrl(value: String): String =
    if (value.startsWith("http://") || value.startsWith("https://")) value
    else "${BuildConfig.API_BASE_URL}${if (value.startsWith("/")) value else "/$value"}"

private fun openLink(context: Context, url: String, onError: (String) -> Unit) {
    if (url.isBlank()) return
    val formatted = when {
        url.startsWith("mailto:") || url.startsWith("tel:") || url.startsWith("http://") || url.startsWith("https://") -> url
        else -> "https://$url"
    }
    val action = when {
        formatted.startsWith("tel:") -> Intent.ACTION_DIAL
        formatted.startsWith("mailto:") -> Intent.ACTION_SENDTO
        else -> Intent.ACTION_VIEW
    }
    try {
        context.startActivity(Intent(action, Uri.parse(formatted)))
    } catch (_: ActivityNotFoundException) {
        onError("No compatible app could open this link.")
    } catch (error: Exception) {
        onError(error.message ?: "The link could not be opened.")
    }
}

private fun installApk(context: Context, apkFile: File) {
    if (!apkFile.exists() || apkFile.length() == 0L) {
        throw IOException("The downloaded update package is empty or missing.")
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        if (!context.packageManager.canRequestPackageInstalls()) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            throw IOException("Please allow 'Install unknown apps' for Jones Portfolio in Settings, then tap Install.")
        }
    }

    try {
        val uri = androidx.core.content.FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    } catch (error: Exception) {
        throw IOException("Could not launch package installer: ${error.message}", error)
    }
}
