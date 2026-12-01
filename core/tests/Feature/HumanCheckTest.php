<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

final class HumanCheckTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['pano.human_check.enabled' => true, 'pano.human_check.max' => 1000]);
    }

    /** Tarayıcının yaptığı gibi bulmacayı çözer. */
    private function solve(array $c): array
    {
        for ($n = 0; $n <= $c['max']; $n++) {
            if (hash('sha256', $c['salt'].$n) === $c['challenge']) {
                return ['salt' => $c['salt'], 'challenge' => $c['challenge'], 'signature' => $c['signature'], 'number' => $n];
            }
        }
        $this->fail('bulmaca çözülemedi');
    }

    public function test_login_needs_a_solved_single_use_challenge(): void
    {
        $this->makeUser();
        $b = $this->browser();
        $b->get('status')->assertJson(['human' => true]);
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertStatus(400)->assertJson(['code' => 'human']);

        $c = $b->get('human_challenge')->assertOk()->json('challenge');
        $wrong = $this->solve($c);
        $wrong['number']++;
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD, 'human' => $wrong])->assertStatus(400);
        $forged = $this->solve($c);
        $forged['signature'] = str_repeat('0', 64);
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD, 'human' => $forged])->assertStatus(400);

        $ok = $this->solve($c);
        $b->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD, 'human' => $ok])->assertOk();
        // aynı çözüm ikinci kez geçmez
        $this->browser()->post('login', ['username' => 'yonetici', 'password' => self::PASSWORD, 'human' => $ok])->assertStatus(400);
    }

    public function test_setup_needs_it_too(): void
    {
        $b = $this->browser();
        $b->post('setup', ['username' => 'yonetici', 'password' => self::PASSWORD])->assertStatus(400)->assertJson(['code' => 'human']);
        $c = $b->get('human_challenge')->json('challenge');
        $b->post('setup', ['username' => 'yonetici', 'password' => self::PASSWORD, 'human' => $this->solve($c)])->assertOk();
    }
}
