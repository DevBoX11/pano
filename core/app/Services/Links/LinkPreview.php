<?php

declare(strict_types=1);

namespace App\Services\Links;

use App\Support\Text;

/** Bir bağlantının başlığını, kapak görselini ve site adını çıkarır (Open Graph, Twitter Card, <title>). */
final class LinkPreview
{
    private const YOUTUBE = '~(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|embed/|live/)|youtu\.be/)([\w-]{11})~';

    public function __construct(private readonly PublicFetcher $fetcher) {}

    public function reachable(string $url): bool
    {
        return \strlen($url) <= 2000 && $this->fetcher->target($url) !== null;
    }

    /** @return array{title: string, image: string, site: string} */
    public function for(string $url): array
    {
        if (preg_match(self::YOUTUBE, $url, $m)) {
            return $this->youtube($m[1]);
        }
        $result = $this->fetcher->get($url);
        if ($result === null) {
            return ['title' => '', 'image' => '', 'site' => ''];
        }
        [$final, $html] = $result;
        if (! preg_match('//u', $html)) {
            $html = mb_convert_encoding($html, 'UTF-8', 'ISO-8859-9');
        }
        $meta = $this->metaTags($html);

        $title = $meta['og:title'] ?? $meta['twitter:title'] ?? '';
        if ($title === '' && preg_match('/<title[^>]*>(.*?)<\/title>/is', $html, $t)) {
            $title = $t[1];
        }
        $image = $meta['og:image'] ?? $meta['og:image:url'] ?? $meta['twitter:image'] ?? $meta['twitter:image:src'] ?? '';
        $image = $image !== '' ? $this->fetcher->absolute(html_entity_decode($image, ENT_QUOTES | ENT_HTML5, 'UTF-8'), $final) : '';
        if (! preg_match('#^https?://#i', $image) || \strlen($image) > 1000) {
            $image = '';
        }
        $site = $meta['og:site_name'] ?? preg_replace('/^www\./', '', (string) parse_url($final, PHP_URL_HOST));

        return ['title' => $this->clean($title), 'image' => $image, 'site' => $this->clean($site)];
    }

    /** YouTube sayfaları bot korumalıdır; başlık resmi oEmbed servisinden, kapak bilinen adresinden alınır. */
    private function youtube(string $videoId): array
    {
        $result = $this->fetcher->get('https://www.youtube.com/oembed?format=json&url='.rawurlencode('https://www.youtube.com/watch?v='.$videoId), 100_000);
        $info = $result !== null ? json_decode($result[1], true) : null;

        return [
            'title' => $this->clean($info['title'] ?? ''),
            'image' => 'https://i.ytimg.com/vi/'.$videoId.'/hqdefault.jpg',
            'site' => 'YouTube'.(! empty($info['author_name']) ? ' · '.$this->clean($info['author_name']) : ''),
        ];
    }

    /** @return array<string, string> meta etiketleri (ilk görülen değer geçerlidir) */
    private function metaTags(string $html): array
    {
        $meta = [];
        if (preg_match_all('/<meta\s[^>]*>/i', $html, $tags)) {
            foreach ($tags[0] as $tag) {
                if (! preg_match('/(?:property|name)\s*=\s*["\']([^"\']+)["\']/i', $tag, $key)) {
                    continue;
                }
                if (! preg_match('/content\s*=\s*(["\'])(.*?)\1/is', $tag, $value)) {
                    continue;
                }
                $meta[strtolower($key[1])] ??= $value[2];
            }
        }

        return $meta;
    }

    private function clean(mixed $value): string
    {
        return Text::limit(trim(html_entity_decode(strip_tags((string) $value), ENT_QUOTES | ENT_HTML5, 'UTF-8')), 200);
    }
}
