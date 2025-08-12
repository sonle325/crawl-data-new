import { PlaywrightCrawler } from 'crawlee';
import fs from 'fs';

// Set up storage directory and output file
const storageDir = './storage';
if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir);

const outputFile = `${storageDir}/eholiday_hotels_dat_lat.json`;
let allHotels = [];

/*
Miền Bắc

https://eholiday.vn/khach-san-ha-noi/
https://eholiday.vn/khach-san-sapa/
https://eholiday.vn/khach-san-quang-ninh/
https://eholiday.vn/khach-san-ha-long/
https://eholiday.vn/khach-san-tam-dao/
https://eholiday.vn/khach-san-moc-chau/
https://eholiday.vn/khach-san-hai-phong/
https://eholiday.vn/khach-san-do-son/
https://eholiday.vn/khach-san-cat-ba/
https://eholiday.vn/khach-san-hoa-binh/
https://eholiday.vn/khach-san-mai-chau/
https://eholiday.vn/khach-san-ninh-binh/
https://eholiday.vn/khach-san-thanh-hoa/
https://eholiday.vn/khach-san-hai-tien/
https://eholiday.vn/khach-san-sam-son/

Miền Trung

https://eholiday.vn/khach-san-nghe-an/
https://eholiday.vn/khach-san-cua-lo/
https://eholiday.vn/khach-san-ha-tinh/
https://eholiday.vn/khach-san-quang-binh/
https://eholiday.vn/khach-san-hue/
https://eholiday.vn/khach-san-da-nang/
https://eholiday.vn/khach-san-hoi-an/
https://eholiday.vn/khach-san-da-lat/
https://eholiday.vn/khach-san-nha-trang/
https://eholiday.vn/khach-san-cam-ranh/
https://eholiday.vn/khach-san-ninh-thuan/
https://eholiday.vn/khach-san-phu-yen/
https://eholiday.vn/khach-san-quy-nhon/

Miền Nam

https://eholiday.vn/khach-san-binh-thuan/
https://eholiday.vn/khach-san-mui-ne/
https://eholiday.vn/khach-san-phan-thiet/
https://eholiday.vn/khach-san-vung-tau/
https://eholiday.vn/khach-san-ho-tram/
https://eholiday.vn/khach-san-con-dao/
https://eholiday.vn/khach-san-ho-chi-minh/
https://eholiday.vn/khach-san-phu-quoc/
https://eholiday.vn/khach-san-tay-ninh/
https://eholiday.vn/khach-san-can-tho/

*/

// Configuration
const baseUrl = 'https://eholiday.vn/khach-san-da-lat/';
const maxPages = 2; // Adjust based on total pages
const startUrls = [baseUrl, ...Array.from({ length: maxPages - 1 }, (_, i) => `${baseUrl}page/${i + 2}/`)];

const crawler = new PlaywrightCrawler({
  minConcurrency: 1,
  maxConcurrency: 2,
  maxRequestsPerMinute: 5,
  requestHandlerTimeoutSecs: 300,
  maxRequestRetries: 3,
  headless: true,
  preNavigationHooks: [
    async ({ page }) => {
      await page.setExtraHTTPHeaders({
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
      });
    },
  ],

  async requestHandler({ page, request, log, crawler }) {
    log.info(`Crawling: ${request.url}`);

    // Wait for hotel items to load
    try {
      await page.waitForSelector('div.itemtour.khachsan', { timeout: 60000 });
    } catch (err) {
      log.error(`Failed to find hotel items on ${request.url}: ${err.message}`);
      await page.screenshot({ path: `${storageDir}/screenshot-error-${Date.now()}.png` });
      return;
    }

    // Scroll to ensure all content loads
    await page.evaluate(async () => {
      for (let i = 0; i < 3; i++) {
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    });

    // Extract hotel data from main page
    const hotelsOnPage = await page.evaluate(() => {
      const hotels = Array.from(document.querySelectorAll('div.itemtour.khachsan'));
      return hotels.map((hotel) => {
        const qs = (sel) => hotel.querySelector(sel);

        // Name
        const nameElement = qs('h3.title-ks a');
        const name = nameElement?.textContent?.trim() || '';

        // Detail link
        let detailLink = qs('a.thumbks')?.getAttribute('href') || '';
        detailLink = detailLink.startsWith('http') ? detailLink : `https://eholiday.vn${detailLink}`;

        // Image
        const imageElement = qs('a.thumbks img');
        const image = imageElement?.getAttribute('src')?.split('?')[0] || '';

        // Rating
        const ratingScore = qs('span.ratingsc')?.textContent?.trim() || '0';
        const ratingDescription = qs('span[style*="color:#ff6700"]')?.textContent?.trim() || '';
        const ratingReviews = qs('span[style*="color: #5c5c5c"]')?.textContent?.replace('|', '')?.trim() || '';

        // Address
        const addressElement = qs('div.wpinfoks .col-xs-12[style*="padding: 5px 10px;height: 60px;"]');
        const address = addressElement?.textContent?.replace(/\s+/g, ' ')?.trim() || '';

        // Facilities
        const facilities = Array.from(hotel.querySelectorAll('span.dsdthlitem'))
          .map(el => el.textContent?.replace(/✔/, '')?.trim())
          .filter(text => text);

        // Price
        const priceElement = qs('span.gia-hotel-list b');
        const price = priceElement?.textContent?.replace('Chỉ từ ', '')?.trim() || '';

        // Package
        const packageElement = qs('div.prod-gallery-label h6');
        const hotelPackage = packageElement?.textContent?.trim() || '';

        return {
          name,
          detailLink,
          image,
          rating: {
            score: ratingScore,
            description: ratingDescription,
            reviews: ratingReviews,
          },
          address,
          facilities,
          price,
          hotelPackage,
          detail: {}, // Placeholder for detail page data
        };
      });
    });

    log.info(`Found ${hotelsOnPage.length} hotels on ${request.url}`);

    // Crawl detail pages
    for (const hotel of hotelsOnPage) {
      if (!hotel.detailLink) continue;

      log.info(`Crawling detail page: ${hotel.detailLink}`);
      const detailPage = await page.context().newPage();
      try {
        await detailPage.goto(hotel.detailLink, { waitUntil: 'domcontentloaded', timeout: 60000 });

        // Scroll to ensure all content loads
        await detailPage.evaluate(async () => {
          for (let i = 0; i < 3; i++) {
            window.scrollTo(0, document.body.scrollHeight);
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
        });

        // Extract detail data
        hotel.detail = await detailPage.evaluate(() => {
          const qs = (sel) => document.querySelector(sel);
          const qsa = (sel) => Array.from(document.querySelectorAll(sel));

          // Images
          const images = qsa('div.prod-gallery-for .slick-slide img').map(img => ({
            url: img?.getAttribute('src')?.split('?')[0] || '',
            alt: img?.getAttribute('alt')?.trim() || '',
          })).filter(img => img.url);

          // Facilities
        //   const facilities = qsa('div.service-collapse.list-service span.service-item').map(item => ({
        //     name: item.textContent?.replace(/.*?\s/, '')?.trim() || '',
        //     available: true,
        //   })).filter(f => f.name);

          // Rooms
          const rooms = qsa('div.bgwhitepks').map(roomBlock => {
            const roomInfo = roomBlock.querySelector('.col-md-4');
            const packageInfo = roomBlock.querySelector('.col-md-8 .dieukiengoipks');
            if (!roomInfo || !packageInfo) return null;

            const name = roomInfo.querySelector('h4 b')?.textContent?.trim() || '';
            const image = roomInfo.querySelector('p.mb-hotel-img img');
            // const roomFacilities = Array.from(roomInfo.querySelectorAll('div.hotel-highlight.list-service span.service-item')).map(item => ({
            //   name: item.textContent?.replace(/.*?\s/, '')?.trim() || '',
            //   icon: item.querySelector('i')?.className || '',
            // }));

            const packages = Array.from(packageInfo.querySelectorAll('.goiphongks')).map(pkg => {
              const name = pkg.querySelector('p[style*="color:#00365d"]')?.textContent?.replace(/.*?\s/, '')?.trim() || '';
              const price = pkg.querySelector('span.rcbprice')?.textContent?.trim() || '';
              const priceDescription = pkg.querySelector('span[style*="color: #00365d; font-size:12px"]')?.textContent?.trim() || '';
              const isBestPrice = !!pkg.querySelector('span.bplabel');
              const details = pkg.querySelector('p[style*="font-size: 14px"]')?.innerHTML
                .split('<br>')
                .map(t => t.replace(/<\/?[^>]+(>|$)/g, '').trim())
                .filter(t => t);
              const benefits = details?.filter(t => t.startsWith('✓')).map(t => t.replace('✓', '').trim()) || [];
              const notes = details?.filter(t => t.startsWith('ⓘ')).map(t => t.replace('ⓘ', '').trim()) || [];
              const bookingName = pkg.querySelector('input#tour_name')?.value || '';
              return { name, price, priceDescription, isBestPrice, benefits, notes, bookingName };
            });

            return {
              name,
              image: { url: image?.src?.split('?')[0] || '', alt: image?.alt || '' },
            //   facilities: roomFacilities,
              packages,
            };
          }).filter(room => room); // Remove null entries

          // Policies
          const policies = {};
          const policySections = qsa('div.accordion-container .set');
          policySections.forEach(section => {
            const title = section.querySelector('a')?.textContent?.replace(/.*?\s/, '').replace('...', '').trim();
            const content = section.querySelector('.contentfaq');
            if (!title || !content) return;

            const items = Array.from(content.querySelectorAll('ul li, p')).map(el => el.textContent?.trim()).filter(t => t);
            if (title.includes('Thời gian nhận - trả phòng')) {
              const [checkIn, checkOut] = items.filter(t => t.includes('Giờ'));
              const notes = items.find(t => !t.includes('Giờ')) || '';
              policies.checkInOut = { checkIn, checkOut, notes };
            } else if (title.includes('Hướng dẫn nhận phòng')) {
              policies.checkInInstructions = items;
            } else if (title.includes('Giá phòng bao gồm')) {
              policies.includedInPrice = items;
            } else if (title.includes('Chính sách trẻ em và phụ thu')) {
              policies.childrenAndExtraBed = items;
            }
          });

          // Detailed Ratings
          const detailedRatings = {};
          qsa('div.col-md-8.col-xs-8 div.progress').forEach(progress => {
            const text = progress.querySelector('span')?.textContent?.trim() || '';
            const [category, score] = text.split(' - ');
            if (category && score) {
              const key = category.toLowerCase().replace(/\s+/g, '');
              detailedRatings[key] = score;
            }
          });

        //   return { images, facilities, rooms, policies, detailedRatings };
          return { images, rooms, policies, detailedRatings };
        });

        await detailPage.close();
      } catch (err) {
        log.error(`Failed to crawl detail page ${hotel.detailLink}: ${err.message}`);
        await detailPage.screenshot({ path: `${storageDir}/screenshot-detail-error-${Date.now()}.png` });
        await detailPage.close();
      }

      // Random delay to avoid rate limiting
      await page.waitForTimeout(2000 + Math.random() * 1000);
    }

    // Add hotels to global list
    allHotels.push(...hotelsOnPage);
    log.info(`Total hotels collected: ${allHotels.length}`);
  },
});

// Run crawler
await crawler.run(startUrls);

// Save results
fs.writeFileSync(outputFile, JSON.stringify(allHotels, null, 2), 'utf-8');
console.log(`Saved ${allHotels.length} hotels to ${outputFile}`);