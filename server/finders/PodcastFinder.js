// Podcast Index lookup for Audiobookshelf 2.39.0, falls back to iTunes
const crypto = require('crypto')
const axios = require('axios')
const Logger = require('../Logger')
const iTunes = require('../providers/iTunes')
const htmlSanitizer = require('../utils/htmlSanitizer')

class PodcastFinder {
  constructor() {
    this.iTunesApi = new iTunes()
  }

  async searchPodcastIndex(term) {
    const key = process.env.PODCASTINDEX_KEY
    const secret = process.env.PODCASTINDEX_SECRET
    if (!key || !secret) {
      Logger.warn('[PodcastIndex] PODCASTINDEX_KEY or PODCASTINDEX_SECRET not set')
      return []
    }

    const date = Math.floor(Date.now() / 1000).toString()
    try {
      const response = await axios.get('https://api.podcastindex.org/api/1.0/search/byterm', {
        params: { q: term, max: 25, fulltext: true },
        headers: {
          'User-Agent': 'Audiobookshelf-PodcastIndex/1.0',
          'X-Auth-Key': key,
          'X-Auth-Date': date,
          Authorization: crypto.createHash('sha1').update(key + secret + date).digest('hex')
        },
        timeout: 10000
      })
      return (response.data.feeds || []).filter((feed) => feed.url && !feed.dead).map((feed) => this.cleanFeed(feed))
    } catch (error) {
      Logger.error(`[PodcastIndex] search request error: ${error.message}`)
      return []
    }
  }

  cleanFeed(feed) {
    return {
      // Audiobookshelf stores "id" as the iTunes ID, so never put a Podcast Index ID here
      id: feed.itunesId || undefined,
      artistId: null,
      title: feed.title,
      artistName: feed.author || feed.ownerName || '',
      description: htmlSanitizer.sanitize(feed.description || ''),
      descriptionPlain: htmlSanitizer.stripAllTags(feed.description || ''),
      releaseDate: feed.newestItemPubdate ? new Date(feed.newestItemPubdate * 1000).toISOString() : null,
      genres: Object.values(feed.categories || {}),
      cover: feed.artwork || feed.image || null,
      trackCount: feed.episodeCount,
      feedUrl: feed.url,
      pageUrl: feed.itunesId ? `https://podcasts.apple.com/podcast/id${feed.itunesId}` : feed.link,
      explicit: !!feed.explicit
    }
  }

  async search(term, options = {}) {
    if (!term) return null
    const results = await this.searchPodcastIndex(term)
    if (results.length) {
      Logger.info(`[PodcastIndex] Search for "${term}" returned ${results.length} results`)
      return results
    }
    Logger.info(`[PodcastIndex] No results for "${term}", using iTunes`)
    return this.iTunesApi.searchPodcasts(term, options)
  }

  async findCovers(term) {
    if (!term) return null
    const results = await this.search(term)
    return results.map((r) => r.cover).filter((r) => r)
  }
}
module.exports = new PodcastFinder()
