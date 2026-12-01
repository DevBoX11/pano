<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+PHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiByeD0iMTQiIGZpbGw9IiMxNjE4MUQiLz48cmVjdCB4PSIxNCIgeT0iMTQiIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgcng9IjQiIGZpbGw9IiNGQTVEMzUiLz48cmVjdCB4PSIzNCIgeT0iMTQiIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgcng9IjQiIGZpbGw9IiNGQTVEMzUiIG9wYWNpdHk9Ii41NSIvPjxyZWN0IHg9IjE0IiB5PSIzNCIgd2lkdGg9IjE2IiBoZWlnaHQ9IjE2IiByeD0iNCIgZmlsbD0iI0ZBNUQzNSIgb3BhY2l0eT0iLjU1Ii8+PHJlY3QgeD0iMzQiIHk9IjM0IiB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIHJ4PSI0IiBmaWxsPSIjRkE1RDM1Ii8+PC9zdmc+">
<title>{{ $appName }}</title>
<script nonce="{{ $nonce }}">
@inline('js/errors.js')
</script>
<style nonce="{{ $nonce }}">{!! $fonts !!}</style>
@foreach ($css as $file)
<link rel="stylesheet" href="{{ $file['url'] }}" integrity="{{ $file['sri'] }}">
@endforeach
</head>
<body>
<div id="root"></div>
{{-- Açılış verisi sayfanın içinde gelir: tarayıcı durum, hesap ve ilk pano için ayrıca sunucuya gitmez --}}
<script type="application/json" id="pano-boot">{!! $boot !!}</script>
@foreach ($js as $file)
<script type="module" nonce="{{ $nonce }}" src="{{ $file['url'] }}" integrity="{{ $file['sri'] }}"></script>
@endforeach
<script nonce="{{ $nonce }}">
@inline('js/rescue.js')
</script>
</body>
</html>
