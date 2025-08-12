import { PlaywrightCrawler } from 'crawlee';
import fs from 'fs';

const storageDir = './storage';
if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir);

const outputFile = `${storageDir}/booking_hotels_DaLat.json`;
let allHotels = [];

/**
 * Trang danh sách ví dụ:
 * https://www.booking.com/searchresults.vi.html?city=-3712045
 */
const startUrls = [
  'https://www.booking.com/searchresults.vi.html?ss=H%C3%B2a+B%C3%ACnh%2C+Vi%E1%BB%87t+Nam&efdco=1&label=gen173nr-1FCAEoggI46AdIKlgEaPQBiAEBmAEquAEXyAEM2AEB6AEB-AECiAIBqAIDuAKq6d3DBsACAdICJDk2ZjZjM2Y3LWQwOTAtNGM4Yi05YTk0LWExNTc1MzRhMGZhYtgCBeACAQ&aid=304142&lang=vi&sb=1&src_elem=sb&src=index&dest_id=6905&dest_type=region&ac_position=0&ac_click_type=b&ac_langcode=vi&ac_suggestion_list_length=5&search_selected=true&search_pageview_id=9fe24495d750001d&ac_meta=GhA5ZmUyNDQ5NWQ3NTAwMDFkIAAoATICdmk6A0hvYUAASgBQAA%3D%3D&checkin=2025-07-18&checkout=2025-07-19&group_adults=2&no_rooms=1&group_children=0',
];

const crawler = new PlaywrightCrawler({
  minConcurrency: 1,
  maxConcurrency: 2,
  maxRequestsPerMinute: 3,
  requestHandlerTimeoutSecs: 60,
  headless: true, // Chạy ở chế độ không headless để mô phỏng trình duyệt

  async requestHandler({ page, request, log, crawler }) {
    log.info(`Đang crawl: ${request.url}`);

    // Chờ trang render xong
    await page.waitForSelector('div[data-testid="property-card-container"]', { timeout: 10000 });

    let loadMore = true;
    while (loadMore && allHotels.length < 500) {
      // Cuộn xuống cuối trang để đảm bảo nút tải thêm có thể hoạt động
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(1000); // Chờ 1 giây để trang ổn định sau khi cuộn

      // Lấy số lượng khách sạn hiện tại trên trang
      const previousHotelCount = await page.evaluate(() => 
        document.querySelectorAll('div[data-testid="property-card-container"]').length
      );
      log.info(`Số khách sạn hiện tại trên trang: ${previousHotelCount}`);

      // Lấy tất cả các thẻ khách sạn trên trang
      const hotelsOnPage = await page.evaluate(() => {
        return Array.from(
          document.querySelectorAll('div[data-testid="property-card-container"]')
        ).map((hotel) => {
          const qs = sel=> hotel.querySelector(sel);

          // Tên khách sạn
          const name = qs('div[data-testid="title"]')?.textContent?.trim() ?? '';

          // Link chi tiết
          const detailLink = qs('a[data-testid="title-link"]')?.getAttribute('href') ?? '';

          // Hình ảnh
          const image = qs('img[data-testid="image"]')?.getAttribute('src') ?? '';

          // Địa điểm
          const location = qs('span[data-testid="address"]')?.textContent?.trim() ?? '';

          // Khoảng cách từ trung tâm
          const distance = qs('span[data-testid="distance"]')?.textContent?.trim() ?? '';

          // Mô tả ngắn
          const description = qs('div.fff1944c52:not([class*="f6e3a11b0d"])')?.textContent?.trim() ?? '';

          // Điểm đánh giá
          const rating = qs('div[data-testid="review-score"] div.f63b14ab7a')?.textContent?.trim() ?? '';

          // Số lượng đánh giá
          const reviewCount = qs('div.fff1944c52.eaa8455879')?.textContent?.trim() ?? '';

          // Đánh giá chất lượng (Tuyệt hảo, Rất tốt, v.v.)
          const quality = qs('div.f63b14ab7a.becbee2f63')?.textContent?.trim() ?? '';

          // Sao khách sạn
          const stars = qs('div[data-testid="rating-stars"]')?.querySelectorAll('span.fc70cba028').length ?? 0;

          return {
            name,
            detailLink,
            image,
            location,
            distance,
            description,
            rating,
            reviewCount,
            quality,
            stars,
          };
        });
      });

      // Crawl chi tiết từng khách sạn
      for (const hotel of hotelsOnPage) {
        if (hotel.detailLink && !allHotels.some((h) => h.detailLink === hotel.detailLink) && allHotels.length < 500) {
          // Mở tab mới để crawl detail
          const detailPage = await page.context().newPage();
          try {
            await detailPage.goto(hotel.detailLink, { waitUntil: 'domcontentloaded', timeout: 20000 });

            // Đợi các selector chính xuất hiện
            await detailPage.waitForSelector('p.address.address_clean, div.hp-description, div#hotelPoliciesInc', { timeout: 10000 });

            // Lấy thông tin chi tiết
            const detailInfo = await detailPage.evaluate(() => {
              // Địa chỉ
              const address = document.querySelector('p.address.address_clean')?.textContent?.trim() || '';

              // Thông tin khách sạn (mô tả)
              const hotelInfo = document.querySelector('div.hp-description')?.innerText?.trim() || '';

              // Quy định chỗ nghỉ
              let policy = '';
              const policyEls = document.querySelectorAll('div#hotelPoliciesInc div.policy');
              if (policyEls.length) {
                policy = Array.from(policyEls).map(el => el.innerText.trim()).join('\n');
              }

              // Thông tin các loại phòng
              const roomClasses = Array.from(document.querySelectorAll('div.room-details')).map(roomEl => {
                const roomName = roomEl.querySelector('span.room-type')?.textContent?.trim() || '';
                const facilities = Array.from(roomEl.querySelectorAll('div.facility-item')).map(f => f.textContent?.trim() || '');
                const price = roomEl.querySelector('div.price-amount')?.textContent?.trim() || '';
                const maxGuests = roomEl.querySelector('div.max-occupancy')?.textContent?.trim() || '';
                return { roomName, facilities, price, maxGuests };
              });

              return { address, hotelInfo, policy, roomClasses };
            });

            hotel.detail = detailInfo;
          } catch (err) {
            hotel.detail = { error: 'Failed to crawl detail', message: err.message };
          } finally {
            await detailPage.close();
          }
          allHotels.push(hotel);
          log.info(`Đã thu thập ${allHotels.length} khách sạn`);
        }
      }

      // Kiểm tra và nhấn nút "Tải thêm kết quả"
      const loadMoreButton = await page.$('button.de576f5064 span.ca2ca5203b');
      if (loadMoreButton && allHotels.length < 70) {
        // Kiểm tra xem nút có bị disabled không
        const isDisabled = await loadMoreButton.evaluate(button => button.disabled);
        if (isDisabled) {
          log.info('Nút "Tải thêm kết quả" bị vô hiệu hóa, dừng lại.');
          loadMore = false;
          await crawler.requestQueue?.drop();
          break;
        }

        log.info('Nhấn nút "Tải thêm kết quả"');
        await loadMoreButton.click();

        // Chờ tối đa 10 giây để kiểm tra xem có thêm dữ liệu không
        try {
          await page.waitForFunction(
            (previousCount) => {
              const currentCount = document.querySelectorAll('div[data-testid="property-card-container"]').length;
              return currentCount > previousCount;
            },
            previousHotelCount,
            { timeout: 10000 } // Tăng thời gian chờ lên 10 giây
          );
          log.info(`Đã tải thêm dữ liệu, số khách sạn trên trang: ${await page.evaluate(() => document.querySelectorAll('div[data-testid="property-card-container"]').length)}`);
        } catch (err) {
          log.info(`Không tải được thêm dữ liệu sau 10 giây: ${err.message}. Dừng lại.`);
          loadMore = false;
          await crawler.requestQueue?.drop();
          break;
        }
      } else {
        log.info('Không tìm thấy nút tải thêm hoặc đã đủ 500 khách sạn, dừng lại.');
        loadMore = false;
        await crawler.requestQueue?.drop();
        break;
      }
    }
  },
});

await crawler.run(startUrls);

// Ghi file
fs.writeFileSync(outputFile, JSON.stringify(allHotels, null, 2), 'utf-8');
console.log(`Đã lưu ${allHotels.length} khách sạn vào ${outputFile}`);