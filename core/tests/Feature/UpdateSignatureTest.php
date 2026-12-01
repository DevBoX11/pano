<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\Update\ReleasePackage;
use Illuminate\Http\UploadedFile;
use RuntimeException;
use Tests\TestCase;
use ZipArchive;

/** Güncelleme paketlerinin imzası. */
final class UpdateSignatureTest extends TestCase
{
    private string $sk;

    protected function setUp(): void
    {
        parent::setUp();
        $kp = sodium_crypto_sign_keypair();
        $this->sk = sodium_crypto_sign_secretkey($kp);
        config(['pano.update_keys' => [base64_encode(random_bytes(32)), base64_encode(sodium_crypto_sign_publickey($kp))]]);
    }

    /** @param  callable(string): (string|null)|null  $sign */
    private function zip(?callable $sign = null, string $body = '<?php echo 1;'): string
    {
        $manifest = (string) json_encode(['app' => 'moganbox-pano', 'version' => '9.0.0', 'files' => ['index.php' => hash('sha256', $body)]]);
        $file = tempnam(sys_get_temp_dir(), 'pkg').'.zip';
        $z = new ZipArchive;
        $z->open($file, ZipArchive::CREATE);
        $z->addFromString('panel/manifest.json', $manifest);
        $z->addFromString('panel/index.php', $body);
        $sig = ($sign ?? fn (string $m) => base64_encode(sodium_crypto_sign_detached($m, $this->sk)))($manifest);
        if ($sig !== null) {
            $z->addFromString('panel/manifest.sig', $sig."\n");
        }
        $z->close();

        return $file;
    }

    private function refused(string $file, string $why): void
    {
        try {
            ReleasePackage::open($file);
            $this->fail('Kabul edilmemeliydi');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString($why, $e->getMessage());
        }
    }

    public function test_signed_package_opens(): void
    {
        $p = ReleasePackage::open($this->zip());
        $p->verify();
        $this->assertSame('9.0.0', $p->version());
        $p->close();
    }

    public function test_unsigned_or_foreign_or_tampered_packages_are_refused(): void
    {
        $this->refused($this->zip(fn () => null), 'imzalı değil');
        $this->refused($this->zip(fn () => 'bozuk!!'), 'imzalı değil');
        $other = sodium_crypto_sign_secretkey(sodium_crypto_sign_keypair());
        $this->refused($this->zip(fn (string $m) => base64_encode(sodium_crypto_sign_detached($m, $other))), 'imzası tutmuyor');
        // Manifest imzalandıktan sonra değiştirilirse
        $this->refused($this->zip(fn (string $m) => base64_encode(sodium_crypto_sign_detached(str_replace('9.0.0', '9.0.1', $m), $this->sk))), 'imzası tutmuyor');
    }

    public function test_file_changed_after_signing_is_caught(): void
    {
        $file = $this->zip();
        $z = new ZipArchive;
        $z->open($file);
        $z->addFromString('panel/index.php', '<?php system($_GET["x"]);');
        $z->close();
        $p = ReleasePackage::open($file);
        $this->expectExceptionMessage('değiştirilmiş');
        $p->verify();
    }

    public function test_local_backups_need_no_signature(): void
    {
        ReleasePackage::open($this->zip(fn () => null), local: true)->close();
        $this->assertTrue(true);
    }

    public function test_upload_endpoint_rejects_unsigned_zip(): void
    {
        $b = $this->signedIn();
        $file = $this->zip(fn () => null);
        $r = $b->upload('update_upload', ['password' => self::PASSWORD], ['file' => new UploadedFile($file, 'paket.zip', 'application/zip', null, true)]);
        $r->assertStatus(400);
        $this->assertStringContainsString('imzalı değil', (string) $r->json('error'));
    }
}
