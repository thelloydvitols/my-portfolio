<?php
/*
 * GitHub webhook deploy for 20i.
 *
 * GitHub calls this on every push. It checks the request really came from
 * GitHub (signed with the shared webhook secret), downloads that commit from
 * the repo, and writes the site files next to this script in public_html.
 *
 * Files this script didn't put there (WordPress leftovers, this script, etc.)
 * are never touched. Files removed from the repo are removed from the site.
 *
 * Settings live in deploy-config.php, ideally in the folder ABOVE public_html
 * so it can never be served. See deploy-config.example.php.
 */

declare(strict_types=1);

const EXCLUDE_PREFIXES = ['.github/', 'deploy/'];
const EXCLUDE_FILES = ['.gitignore', '.gitattributes', 'README.md'];
const PROTECTED_FILES = ['deploy.php', 'deploy-config.php', 'deploy.log', 'deploy-manifest.json', '.htaccess'];

$webRoot = __DIR__;

function respond(int $code, string $message): void
{
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    echo $message, "\n";
    exit;
}

// Find the config: above public_html first, then alongside this script.
$config = null;
$dataDir = null;
foreach ([dirname($webRoot), $webRoot] as $dir) {
    if (@is_file("$dir/deploy-config.php")) {
        $config = require "$dir/deploy-config.php";
        $dataDir = $dir;
        break;
    }
}
if (!is_array($config) || empty($config['webhook_secret']) || empty($config['repo'])) {
    respond(500, 'Deploy is not configured');
}

function logLine(string $message): void
{
    global $dataDir;
    @file_put_contents("$dataDir/deploy.log", '[' . gmdate('Y-m-d H:i:s') . " UTC] $message\n", FILE_APPEND | LOCK_EX);
}

function fail(string $message): void
{
    logLine("FAILED: $message");
    respond(500, $message);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, 'POST only');
}

// Verify the request is signed with our shared secret.
$body = file_get_contents('php://input');
$signature = $_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? '';
$expected = 'sha256=' . hash_hmac('sha256', $body, $config['webhook_secret']);
if (!hash_equals($expected, $signature)) {
    logLine('Rejected request with bad signature from ' . ($_SERVER['REMOTE_ADDR'] ?? '?'));
    respond(403, 'Bad signature');
}

$event = $_SERVER['HTTP_X_GITHUB_EVENT'] ?? '';
if ($event === 'ping') {
    logLine('Ping received, webhook is connected');
    respond(200, 'pong');
}
if ($event !== 'push') {
    respond(202, "Ignored event: $event");
}

// GitHub sends JSON, or form-encoded "payload=..." depending on webhook settings.
$json = strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/x-www-form-urlencoded') === 0
    ? ($_POST['payload'] ?? '')
    : $body;
$payload = json_decode($json, true);
$branch = $config['branch'] ?? 'main';
if (($payload['ref'] ?? '') !== "refs/heads/$branch") {
    respond(202, 'Ignored: not the ' . $branch . ' branch');
}
$sha = $payload['after'] ?? '';
if (!preg_match('/^[0-9a-f]{40}$/', $sha)) {
    respond(202, 'Ignored: no commit (branch deleted?)');
}

// One deploy at a time.
$lock = fopen("$dataDir/deploy.lock", 'c');
if (!$lock || !flock($lock, LOCK_EX)) {
    fail('Could not get deploy lock');
}

// Download the commit as a zip.
$zipPath = tempnam($dataDir, 'deploy');
$fh = fopen($zipPath, 'wb');
$headers = ['Accept: application/vnd.github+json', 'User-Agent: 20i-deploy', 'X-GitHub-Api-Version: 2022-11-28'];
if (!empty($config['github_token'])) {
    $headers[] = 'Authorization: Bearer ' . $config['github_token'];
}
$ch = curl_init("https://api.github.com/repos/{$config['repo']}/zipball/$sha");
curl_setopt_array($ch, [
    CURLOPT_FILE => $fh,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_HTTPHEADER => $headers,
    CURLOPT_FAILONERROR => true,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 60,
]);
$ok = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$curlError = curl_error($ch);
curl_close($ch);
fclose($fh);
if (!$ok) {
    @unlink($zipPath);
    fail("Download failed (HTTP $httpCode) $curlError. Check the GitHub token.");
}

$zip = new ZipArchive();
if ($zip->open($zipPath) !== true) {
    @unlink($zipPath);
    fail('Downloaded file is not a valid zip');
}

// Work out which files to publish. Zip entries look like "owner-repo-sha/path".
$files = [];
for ($i = 0; $i < $zip->numFiles; $i++) {
    $name = $zip->getNameIndex($i);
    if (substr($name, -1) === '/') {
        continue;
    }
    $rel = substr($name, strpos($name, '/') + 1);
    if ($rel === '' || strpos($rel, '..') !== false || strpos($rel, '\\') !== false || $rel[0] === '/') {
        continue;
    }
    if (in_array($rel, EXCLUDE_FILES, true) || in_array($rel, PROTECTED_FILES, true)) {
        continue;
    }
    foreach (EXCLUDE_PREFIXES as $prefix) {
        if (strpos($rel, $prefix) === 0) {
            continue 2;
        }
    }
    $files[$rel] = $i;
}
if (!$files) {
    $zip->close();
    @unlink($zipPath);
    fail('No site files found in the commit, refusing to deploy');
}

// Write each file via a temp file + rename so visitors never see a half-written page.
foreach ($files as $rel => $index) {
    $dest = "$webRoot/$rel";
    $dir = dirname($dest);
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        fail("Could not create folder for $rel");
    }
    $data = $zip->getFromIndex($index);
    if ($data === false || file_put_contents("$dest.deploytmp", $data) === false || !rename("$dest.deploytmp", $dest)) {
        fail("Could not write $rel");
    }
}
$zip->close();
@unlink($zipPath);

// Remove files that an earlier deploy published but are no longer in the repo.
$manifestPath = "$dataDir/deploy-manifest.json";
$previous = json_decode((string) @file_get_contents($manifestPath), true) ?: [];
$removed = 0;
foreach (array_diff($previous, array_keys($files)) as $rel) {
    if (@is_file("$webRoot/$rel") && @unlink("$webRoot/$rel")) {
        $removed++;
    }
}
file_put_contents($manifestPath, json_encode(array_keys($files), JSON_PRETTY_PRINT));

$summary = 'Deployed ' . substr($sha, 0, 7) . ': ' . count($files) . ' file(s) written, ' . $removed . ' removed';
logLine($summary);
respond(200, $summary);
