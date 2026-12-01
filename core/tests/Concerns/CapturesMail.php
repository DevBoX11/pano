<?php

declare(strict_types=1);

namespace Tests\Concerns;

use App\Services\Mail\Mailer;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\RawMessage;

/** Gönderilen e-postaları $sent dizisine toplar; hiçbiri dışarı çıkmaz. */
trait CapturesMail
{
    protected array $sent = [];

    protected function captureMail(): void
    {
        $this->withoutDefer();
        $box = &$this->sent;
        Mailer::$transportOverride = new class($box) implements TransportInterface
        {
            public function __construct(private array &$box) {}

            public function send(RawMessage $message, ?Envelope $envelope = null): ?SentMessage
            {
                $this->box[] = $message;

                return new SentMessage($message, $envelope ?? Envelope::create($message));
            }

            public function __toString(): string
            {
                return 'test://';
            }
        };
    }

    protected function tearDown(): void
    {
        Mailer::$transportOverride = null;
        parent::tearDown();
    }
}
