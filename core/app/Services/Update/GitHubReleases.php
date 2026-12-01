<?php

declare(strict_types=1);

namespace App\Services\Update;

use App\Models\Meta;
use App\Services\Crypto\Sealer;
use App\Support\Text;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * GitHub yayınları üzerinden güncelleme denetimi ve indirme.
 * Depo özel olabilir; bağlantı salt okunur bir kişisel erişim tokenıyla kurulur ve token şifreli saklanır.
 */
final class GitHubReleases
{
    private const PUBLIC_API = 'https://api.github.com';

    private const CACHE_FOR = 6 * 3600;

    private const MAX_REDIRECTS = 5;

    private const ASSET_PATTERN = '/^moganbox-panel-v[0-9.]+\.zip$/';

    public function __construct(private readonly Sealer $sealer, private readonly string $api, private readonly string $version, private readonly int $maxDownload) {}

    /** "https://github.com/kullanıcı/depo.git" gibi girişleri "kullanıcı/depo" biçimine indirger. */
    public static function normalizeRepo(string $input): string
    {
        $repo = (string) preg_replace('~^(https?://)?(www\.)?github\.com/~i', '', trim($input));

        return (string) preg_replace('~(\.git)?/*$~', '', $repo);
    }

    public static function validRepo(string $repo): bool
    {
        return preg_match('~^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$~', $repo) === 1;
    }

    public static function validToken(string $token): bool
    {
        return preg_match('~^(github_pat_|ghp_)[A-Za-z0-9_]{20,250}$~', $token) === 1;
    }

    /** @return array{repo: string, token: string}|null Bağlantı kurulmamışsa null */
    public function settings(): ?array
    {
        $repo = Meta::read('gh_repo');
        $token = $this->sealer->unseal(Meta::read('gh_token'));

        return ($repo && $token) ? ['repo' => $repo, 'token' => $token] : null;
    }

    /** Sistem sayfasında gösterilen durum (token gösterilmez, yalnızca son 4 karakteri). */
    public function status(): ?array
    {
        $s = $this->settings();

        return $s === null ? null : [
            'repo' => $s['repo'],
            'token_hint' => '…'.substr($s['token'], -4),
            'last' => json_decode((string) Meta::read('gh_last'), true),
        ];
    }

    /**
     * Depoya erişimi dener ve bağlantıyı kaydeder.
     *
     * @return int GitHub'ın yanıt kodu (200 değilse bağlantı kaydedilmez)
     */
    public function connect(string $repo, string $token): int
    {
        [$code] = $this->request('/repos/'.$repo, $token);
        if ($code === 200) {
            Meta::write('gh_repo', $repo);
            Meta::write('gh_token', $this->sealer->seal($token));
            Meta::write('gh_last', null);
        }

        return $code;
    }

    public function disconnect(): void
    {
        foreach (['gh_repo', 'gh_token', 'gh_last'] as $key) {
            Meta::write($key, null);
        }
    }

    /**
     * En son yayını sorar.
     *
     * @param  bool  $useCache  Son 6 saat içinde sorulduysa GitHub'a gitmeden o sonucu döner
     * @return array<string, mixed>
     */
    public function check(bool $useCache): array
    {
        $s = $this->settings();
        if ($s === null) {
            throw new RuntimeException('GitHub bağlantısı kurulmamış.');
        }
        if ($useCache) {
            $cached = json_decode((string) Meta::read('gh_last'), true);
            if (\is_array($cached) && ($cached['checked_ts'] ?? 0) > time() - self::CACHE_FOR && ($cached['current'] ?? '') === $this->version) {
                return $cached;
            }
        }
        [$code, $body] = $this->request('/repos/'.$s['repo'].'/releases/latest', $s['token']);
        if ($code === 404 && $this->request('/repos/'.$s['repo'], $s['token'])[0] === 200) {
            // Depo var ama henüz yayın yok
            return $this->remember(['latest' => null, 'current' => $this->version, 'newer' => false, 'notes' => '', 'asset_id' => null, 'published' => '']);
        }
        if ($code !== 200) {
            throw new RuntimeException(self::explain($code));
        }
        $release = (array) json_decode($body, true);
        $tag = ltrim((string) ($release['tag_name'] ?? ''), 'vV');
        if (! preg_match('/^\d+(\.\d+){1,3}$/', $tag)) {
            throw new RuntimeException('Son yayının etiketi bir sürüm numarası değil: '.Text::limit((string) ($release['tag_name'] ?? ''), 40));
        }
        $asset = null;
        foreach ((array) ($release['assets'] ?? []) as $candidate) {
            if (preg_match(self::ASSET_PATTERN, (string) ($candidate['name'] ?? ''))) {
                $asset = $candidate;
                break;
            }
        }

        return $this->remember([
            'latest' => $tag,
            'current' => $this->version,
            'newer' => version_compare($tag, $this->version) > 0,
            'notes' => Text::limit((string) ($release['body'] ?? ''), 2000),
            'asset_id' => $asset ? (int) $asset['id'] : null,
            'asset_size' => $asset ? (int) ($asset['size'] ?? 0) : 0,
            'published' => (string) ($release['published_at'] ?? ''),
        ]);
    }

    /** Yayının zip dosyasını $target yoluna indirir. */
    public function download(int $assetId, string $target): void
    {
        $s = $this->settings();
        if ($s === null) {
            throw new RuntimeException('GitHub bağlantısı kurulmamış.');
        }
        [$code] = $this->request('/repos/'.$s['repo'].'/releases/assets/'.$assetId, $s['token'], 'application/octet-stream', $target);
        if ($code !== 200) {
            @unlink($target);
            throw new RuntimeException(self::explain($code));
        }
        if (! is_file($target) || filesize($target) === 0) {
            throw new RuntimeException('İndirilen dosya kaydedilemedi.');
        }
    }

    public static function explain(int $code): string
    {
        return match ($code) {
            401 => "Token geçersiz ya da süresi dolmuş. GitHub'da yeni bir token oluşturup tekrar bağla.",
            403 => 'Token bu işleme izin vermiyor. Token oluştururken "Contents: Read-only" iznini verdiğinden emin ol.',
            404 => 'Depo bulunamadı ya da token bu depoyu göremiyor. Depo adını ve tokenın erişebildiği depoları kontrol et.',
            default => "GitHub beklenmeyen bir yanıt verdi (kod {$code}).",
        };
    }

    /**
     * GitHub'a istek atar. Yönlendirmeler elle izlenir: yetki başlığı yalnızca API adresine gönderilir;
     * indirme bağlantısına (imzalı, geçici adres) yönlendirilince token gönderilmez ve GitHub dışı adrese gidilmez.
     *
     * @param  string|null  $sink  Verilirse gövde bu dosyaya yazılır
     * @return array{0: int, 1: string} [http kodu, gövde]
     */
    private function request(string $path, string $token, string $accept = 'application/vnd.github+json', ?string $sink = null): array
    {
        $url = $this->api.$path;
        for ($hop = 0; $hop < self::MAX_REDIRECTS; $hop++) {
            if (! $this->hostAllowed($url)) {
                throw new RuntimeException('GitHub dışı bir adrese yönlendirildi, işlem durduruldu.');
            }
            $limit = $sink !== null ? $this->maxDownload : 2_000_000;
            $options = [
                'allow_redirects' => false,
                'progress' => function ($total, $downloaded) use ($limit): void {
                    if ($downloaded > $limit) {
                        throw new RuntimeException('Dosya beklenenden büyük.');
                    }
                },
            ];
            if ($sink !== null) {
                $options['sink'] = $sink;
            }
            $pending = Http::withOptions($options)->timeout($sink !== null ? 120 : 60)->connectTimeout(8)->withHeaders([
                'Accept' => $accept, 'User-Agent' => 'MoganboxPano/'.$this->version, 'X-GitHub-Api-Version' => '2022-11-28',
            ]);
            if (str_starts_with($url, $this->api.'/')) {
                $pending = $pending->withToken($token);
            }
            try {
                /** @var Response $response */
                $response = $pending->get($url);
            } catch (\Throwable $e) {
                throw new RuntimeException("GitHub'a bağlanılamadı: ".Text::limit($e->getMessage(), 120));
            }
            $location = (string) $response->header('Location');
            if ($response->redirect() && $location !== '') {
                $url = $location;

                continue;
            }

            return [$response->status(), $sink !== null ? '' : $response->body()];
        }
        throw new RuntimeException('Çok fazla yönlendirme.');
    }

    private function hostAllowed(string $url): bool
    {
        if ($this->api !== self::PUBLIC_API) {
            return true; // test ortamı
        }
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        if (strtolower((string) parse_url($url, PHP_URL_SCHEME)) !== 'https') {
            return false;
        }

        return $host === 'api.github.com' || $host === 'github.com' || str_ends_with($host, '.githubusercontent.com');
    }

    /** @param array<string, mixed> $result */
    private function remember(array $result): array
    {
        $result += ['checked' => gmdate('c'), 'checked_ts' => time()];
        Meta::write('gh_last', (string) json_encode($result, JSON_UNESCAPED_UNICODE));

        return $result;
    }
}
