import { state, $ } from "./core/state.js";
import { SVG_NOTE, svgNode } from "./core/icons.js";
import { el, showToast } from "./core/ui.js";
import { apiGet } from "./core/api.js";
import { switchView } from "./navigation.js";
import { openAlbumView } from "./library/playlists.js";
import { renderTrackList } from "./library/tracks.js";
import { createSearch } from "./search-controller.js";

export const { runSearch, renderSearchFiltered, parseVideoLink } = createSearch({
  state, $, SVG_NOTE, svgNode, el, showToast, apiGet, switchView, openAlbumView, renderTrackList, document,
});
