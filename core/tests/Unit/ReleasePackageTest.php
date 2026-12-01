<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Services\Update\ReleasePackage;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ReleasePackageTest extends TestCase
{
    #[DataProvider('paths')]
    public function test_only_application_files_are_writable(string $path, bool $safe): void
    {
        $this->assertSame($safe, ReleasePackage::safePath($path));
    }

    public static function paths(): array
    {
        return [
            ['index.php', true], ['core/app/Models/User.php', true], ['core/.htaccess', true], ['assets/fonts/inter-latin-400-normal.woff2', true],
            ['config.php', false], ['uploads/x.php', false], ['backups/x.php', false], ['storage/app/x.php', false],
            ['../evil.php', false], ['core/../../evil.php', false], ['/etc/passwd', false], ['a//b.php', false], ['./a.php', false],
            ['core\\evil.php', false], ["a\0.php", false], ['shell.phtml', false], ['run.sh', false], ['core/artisan', false], ['', false],
        ];
    }
}
