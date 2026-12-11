<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
ini_set('display_errors', '0');

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(int $status, string $code, string $message): void
{
    respond($status, ['ok' => false, 'error' => ['code' => $code, 'message' => $message]]);
}

// public_html/api/kirim.php -> naik 2 tingkat = /home/USERNAME
$configFile = getenv('DEUA_CONFIG') ?: dirname(__DIR__, 2) . '/deua_config.php';
if (!is_file($configFile)) {
    fail(500, 'CONFIG', 'File konfigurasi tidak ditemukan');
}
$config = require $configFile;
foreach (['gas_url', 'gas_token', 'client_key'] as $k) {
    if (empty($config[$k]) || str_starts_with_compat($config[$k], 'GANTI_')) {
        fail(500, 'CONFIG', "Konfigurasi '$k' belum diisi");
    }
}

function str_starts_with_compat(string $s, string $prefix): bool
{
    return strncmp($s, $prefix, strlen($prefix)) === 0;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    fail(405, 'METHOD', 'Gunakan POST');
}

if (!hash_equals($config['client_key'], (string)($_SERVER['HTTP_X_API_KEY'] ?? ''))) {
    fail(401, 'UNAUTHORIZED', 'API key salah');
}

$raw = (string)file_get_contents('php://input', false, null, 0, 16385);
if (strlen($raw) > 16384) {
    fail(413, 'TOO_LARGE', 'Body maksimal 16 KB');
}
$input = json_decode($raw, true);
if (!is_array($input)) {
    fail(400, 'BAD_JSON', 'Body harus JSON');
}

$action = $input['action'] ?? 'save';
if (!in_array($action, ['save', 'list'], true)) {
    fail(422, 'VALIDATION', 'action harus "save" atau "list"');
}

$payload = ['token' => $config['gas_token'], 'action' => $action];

if ($action === 'save') {
    $data = $input['data'] ?? null;
    if (!is_array($data) || !is_string($data['nama'] ?? null) || trim($data['nama']) === '') {
        fail(422, 'VALIDATION', 'data.nama wajib diisi');
    }
    $requestId = $input['request_id'] ?? bin2hex(random_bytes(16));
    if (!is_string($requestId) || !preg_match('/^[A-Za-z0-9_-]{8,64}$/', $requestId)) {
        fail(422, 'VALIDATION', 'request_id harus 8-64 karakter (huruf, angka, _ -)');
    }
    $payload['request_id'] = $requestId;
    $payload['data'] = $data;
}

$ch = curl_init($config['gas_url']);
curl_setopt_array($ch, [
    // Pakai CURLOPT_POST (bukan CUSTOMREQUEST): Apps Script membalas 302
    // dan redirect-nya harus diambil dengan GET.
    CURLOPT_POST           => true,
    CURLOPT_POSTFIELDS     => json_encode($payload),
    CURLOPT_HTTPHEADER     => ['Content-Type: application/json', 'Expect:'],
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_MAXREDIRS      => 5,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT        => 30,
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_SSL_VERIFYHOST => 2,
]);
$response = curl_exec($ch);
$errno    = curl_errno($ch);
$error    = curl_error($ch);
$status   = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
unset($ch);

$requestId = $payload['request_id'] ?? null;

if ($response === false || $errno !== 0) {
    error_log("[kirim.php] cURL $errno: $error");
    respond($errno === CURLE_OPERATION_TIMEDOUT ? 504 : 502, [
        'ok' => false,
        'error' => ['code' => 'UPSTREAM_CURL', 'message' => 'Gagal menghubungi Apps Script'],
        'request_id' => $requestId, // kirim ulang dengan ID ini agar tidak dobel
    ]);
}

$result = json_decode((string)$response, true);
if ($status !== 200 || !is_array($result) || !isset($result['ok'])) {
    error_log("[kirim.php] HTTP $status, respons bukan JSON: " . substr(strip_tags((string)$response), 0, 300));
    respond(502, [
        'ok' => false,
        'error' => ['code' => 'UPSTREAM_INVALID', 'message' => "Respons Apps Script tidak valid (HTTP $status)"],
        'request_id' => $requestId,
    ]);
}

if (!$result['ok']) {
    $map = ['UNAUTHORIZED' => 502, 'VALIDATION' => 422, 'BUSY' => 503];
    respond($map[$result['error']['code'] ?? ''] ?? 502, $result);
}

respond(200, $result);
