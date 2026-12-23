"""Public HTTP routes. Handlers receive the request, parameters and configuration."""
from . import catalog, lyrics, media, preferences, video

GET_ROUTES = {
    "/api/health": preferences.get_health,
    "/api/config": preferences.get_config,
    "/api/library": preferences.get_library,
    "/api/search": catalog.get_search,
    "/api/album": catalog.get_album,
    "/api/recommendations": catalog.get_recommendations,
    "/api/local/scan": media.get_local_scan,
    "/api/local/video": media.get_local_video,
    "/api/cloud/list": media.get_cloud_list,
    "/api/local/stream": media.get_local_stream,
    "/api/local/cover": media.get_local_cover,
    "/api/local/image": media.get_local_image,
    "/api/local/read_lrc": media.get_local_read_lrc,
    "/api/decoder/status": media.get_decoder_status,
    "/api/decoder/probe": media.get_decoder_probe,
    "/api/proxy/image": media.get_proxy_image,
    "/api/cloud/stream": media.get_cloud_stream,
    "/api/proxy/audio": media.get_proxy_audio,
}

POST_ROUTES = {
    "/api/config": preferences.post_config,
    "/api/library": preferences.post_library,
    "/api/local/metadata": media.post_local_metadata,
    "/api/local/batch_cover": media.post_local_batch_cover,
    "/api/local/delete": media.post_local_delete,
    "/api/local/reveal": media.post_local_reveal,
    "/api/lyrics/search": lyrics.post_lyrics_search,
    "/api/lyrics/generate": lyrics.post_lyrics_generate,
    "/api/lyrics/translate": lyrics.post_lyrics_translate,
    "/api/parse_video_url": video.post_parse_video_url,
    "/api/apple/control": preferences.post_apple_control,
}
