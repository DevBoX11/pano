<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Services\Auth\Base32;
use App\Services\Auth\Device;
use App\Services\Auth\Totp;
use App\Services\Crypto\Sealer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class CryptoTest extends TestCase
{
    private function sealer(): Sealer
    {
        return new Sealer(str_repeat('k', 32));
    }

    public function test_sealed_value_round_trips_and_is_not_plaintext(): void
    {
        $sealed = $this->sealer()->seal('çok gizli');
        $this->assertStringStartsWith('v1:', $sealed);
        $this->assertStringNotContainsString('gizli', $sealed);
        $this->assertSame('çok gizli', $this->sealer()->unseal($sealed));
        $this->assertNotSame($sealed, $this->sealer()->seal('çok gizli'), 'her şifreleme farklı bir nonce kullanmalı');
    }

    /** 3.x sürümlerinin yazdığı değerler (aynı anahtarla) olduğu gibi okunmalı. */
    public function test_reads_values_sealed_by_version_3(): void
    {
        $this->assertSame('JBSWY3DPEHPK3PXP', $this->sealer()->unseal('v1:1YHb0aLjOXrMSQ5d5s+/8XbIIslntYVSXcIGyh4em1pmvmF7OWny8xpb4H/ZTznfQG+f7eDwdRc='));
        $this->assertSame('ghp_exampletoken', $this->sealer()->unseal('v2:AQEBAQEBAQEBAQEB84FOl7lyvQImgc1vcopzqzCHiPUQhfGBNVZVCxn8FGk='));
    }

    public function test_unsealing_fails_closed(): void
    {
        $sealed = $this->sealer()->seal('gizli');
        $this->assertSame('', (new Sealer(str_repeat('x', 32)))->unseal($sealed), 'başka anahtar');
        $this->assertSame('', $this->sealer()->unseal(substr($sealed, 0, -4).'AAAA'), 'değiştirilmiş veri');
        $this->assertSame('', $this->sealer()->unseal('v1:###'));
        $this->assertSame('', $this->sealer()->unseal(null));
        $this->assertSame('eski düz değer', $this->sealer()->unseal('eski düz değer'), 'şifreleme öncesinden kalan değer');
    }

    public function test_base32_matches_version_3(): void
    {
        $this->assertSame('NBSWY3DPEB3W64TMMQQQ', Base32::encode('hello world!'));
        $this->assertSame('hello world!', Base32::decode('nbsw y3dp-eb3w 64tm mqqq'));
    }

    /** RFC 6238 Ek B test vektörleri (SHA-1), son 6 hane. */
    #[DataProvider('rfcVectors')]
    public function test_totp_matches_rfc_6238(int $time, string $code): void
    {
        $secret = Base32::encode('12345678901234567890');
        $totp = new Totp;
        $this->assertSame($code, $totp->code($secret, intdiv($time, 30)));
        $this->assertSame(intdiv($time, 30), $totp->matchingStep($secret, $code, $time));
    }

    public static function rfcVectors(): array
    {
        return [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']];
    }

    public function test_totp_accepts_one_step_of_clock_drift_only(): void
    {
        $totp = new Totp;
        $secret = 'JBSWY3DPEHPK3PXP';
        $this->assertSame('124562', $totp->code($secret, 55555555), '3.x ile aynı kod');
        $now = 55555555 * 30;
        $this->assertSame(55555555, $totp->matchingStep($secret, '124 562', $now + 30), 'bir önceki adım, boşluklu yazım');
        $this->assertSame(55555555, $totp->matchingStep($secret, '124562', $now - 30), 'bir sonraki adım');
        $this->assertNull($totp->matchingStep($secret, '124562', $now + 90));
        $this->assertNull($totp->matchingStep($secret, '12456', $now));
        $this->assertNull($totp->matchingStep('', '124562', $now));
    }

    public function test_device_names_and_masked_addresses(): void
    {
        $this->assertSame('Safari · Mac', Device::name('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'));
        $this->assertSame('Edge · Windows', Device::name('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36 Edg/120.0'));
        $this->assertSame('Tarayıcı', Device::name('curl/8'));
        $this->assertSame('203.0.113.x', Device::maskIp('203.0.113.77'));
        $this->assertSame('2001:db8:85a3:…', Device::maskIp('2001:db8:85a3::8a2e:370:7334'));
    }
}
