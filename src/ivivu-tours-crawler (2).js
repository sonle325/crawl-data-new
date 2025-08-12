// scrape-ivivu-tours.ts
import { PlaywrightCrawler } from 'crawlee';
import fs from 'fs';

const storageDir = './storage';
if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir);

const outputFile = `${storageDir}/ivivu_tours.json`;
let allTours = [];

/**
 * Trang danh sách ví dụ:
 * https://www.ivivu.com/ve-vui-choi/tim-kiem?destination=2-3-4-5-6-7-8-9-10-11-12-42-43-45-47-48-49-51-1074-1175-1177-1180-1181&searchType=2&sortBy=1
 */
const startUrls = [
  'https://www.ivivu.com/ve-vui-choi/tim-kiem?destination=2-3-4-5-6-7-8-9-10-11-12-42-43-45-47-48-49-51-1074-1175-1177-1180-1181&searchType=2&sortBy=1',
];

const crawler = new PlaywrightCrawler({
  minConcurrency: 1,
  maxConcurrency: 2,
  maxRequestsPerMinute: 3,
  requestHandlerTimeoutSecs: 120,

  async requestHandler({ page, request, log }) {
    log.info(`Đang crawl: ${request.url}`);

    let previousTourCount = 0;
    let hasMoreData = true;

    while (hasMoreData) {
      // Chờ trang render và có thẻ s-item
      await page.waitForSelector('a.s-item', { timeout: 15000 });

      // Lấy tất cả các thẻ tour trên trang hiện tại
      const toursOnPage = await page.evaluate((prevCount) => {
        const tours = Array.from(document.querySelectorAll('a.s-item')).slice(prevCount);
        return tours.map((tour) => {
          const qs = (sel) => tour.querySelector(sel);

          const name = qs('.item-name')?.textContent?.trim() ?? '';
          let detailLink = tour.getAttribute('href') ?? '';
          detailLink = detailLink.startsWith('http') ? detailLink : `https://www.ivivu.com${detailLink}`;
          detailLink = detailLink.split('?')[0]; // Loại bỏ query parameters
          const image = qs('.item-image')?.getAttribute('src') ?? '';
          const descriptionList = qs('.item-desc ul');
          const description = descriptionList
            ? Array.from(descriptionList.querySelectorAll('li'))
                .map((li) => li.textContent?.trim() ?? '')
                .filter((text) => text)
                .join('; ')
            : '';
          const price = qs('.item-sale-price span')?.textContent?.trim() ?? '';
          return {
            name,
            detailLink,
            image,
            description,
            price,
          };
        });
      }, previousTourCount);

      // Cập nhật số lượng tour đã crawl
      previousTourCount = await page.evaluate(() => document.querySelectorAll('a.s-item').length);

      // Crawl chi tiết từng tour
      for (const tour of toursOnPage) {
        if (tour.detailLink && !allTours.some((t) => t.detailLink === tour.detailLink)) {
          const detailPage = await page.context().newPage();
          try {
            await detailPage.goto(tour.detailLink, { waitUntil: 'domcontentloaded', timeout: 30000 });
            // Đợi selector chính hoặc fallback
            await detailPage.waitForSelector('.title-page h1, .tkc__html-container, .experience-container', { timeout: 15000 }).catch(() => {
              log.info(`Không tìm thấy selector chính trên ${tour.detailLink}, tiếp tục với dữ liệu có sẵn.`);
            });

            const detailInfo = await detailPage.evaluate(() => {
              // Title
              const title = document.querySelector('.title-page h1')?.textContent?.trim() || 
                            document.querySelector('.breadcrumb__item-active')?.textContent?.trim() || '';

              // Rating and Reviews
              const rating = document.querySelector('.badge-promo span')?.textContent?.trim() || '';
              const reviewStatus = document.querySelector('.xeploai.text-bold')?.textContent?.trim() || '';
              const reviewCount = document.querySelector('.danhgia span')?.textContent?.trim() || '';

              // Images
              const mainImage = document.querySelector('.banner-left img.w-100')?.getAttribute('src') || '';
              const additionalImages = Array.from(document.querySelectorAll('.banner-right img'))
                .map((img) => img.getAttribute('src') || '')
                .filter((src) => src);

              // Highlights
              const highlights = Array.from(document.querySelectorAll('.high-lights .content-info ul li'))
                .map((li) => li.textContent?.trim() || '')
                .filter((text) => text)
                .join('; ');

              // Service Information
              const serviceInfo = document.querySelector('.tkc__html-container .html-container')?.innerText?.trim() || '';

              // Packages
              const packages = Array.from(document.querySelectorAll('.list-tickets-group .ticket-item')).map((pkg) => {
                const packageName = pkg.querySelector('.ticket-name h4')?.textContent?.trim() || '';
                const packageDescription = pkg.querySelector('.ticket-description-promo p')?.textContent?.trim() || '';
                const packagePrice = pkg.querySelector('.ticket-price-group .base-rate')?.textContent?.trim() || '';
                const availableDates = Array.from(pkg.querySelectorAll('.date-suggest .date-suggest-item'))
                  .map((date) => date.textContent?.trim() || '')
                  .filter((text) => text);
                return { packageName, packageDescription, packagePrice, availableDates };
              });

              // Location Information
              const experienceLocation = document.querySelector('.experience-name p')?.textContent?.trim() || '';
              const experienceAddress = document.querySelector('.experience-address p')?.textContent?.trim() || '';
              const exchangeLocation = document.querySelector('.location-name p')?.textContent?.trim() || '';
              const exchangeAddress = document.querySelector('.location-desc p')?.textContent?.trim() || '';
              const operatingHours = Array.from(document.querySelectorAll('.time-value p'))
                .map((time) => time.textContent?.trim() || '')
                .filter((text) => text)
                .join('; ');

              // Cancellation Policy
              const cancellationPolicy = Array.from(document.querySelectorAll('.item-detail ul.content'))
                .filter((ul) => ul.innerHTML.includes('Cách thu phí huỷ'))
                .map((ul) => ul.textContent?.trim() || '')
                .join('; ') || '';

              return {
                title,
                rating,
                reviewStatus,
                reviewCount,
                images: [mainImage, ...additionalImages],
                highlights,
                serviceInfo,
                packages,
                experienceLocation,
                experienceAddress,
                exchangeLocation,
                exchangeAddress,
                operatingHours,
                cancellationPolicy,
              };
            });
            tour.detail = detailInfo;
          } catch (err) {
            tour.detail = { error: 'Failed to crawl detail', message: err.message };
          } finally {
            await detailPage.close();
          }
          allTours.push(tour);
          log.info(`Đã crawl tour: ${tour.name}`);
        }
      }

      // Kiểm tra nút "Xem thêm"
      const loadMoreButton = await page.$('div.load-more-wrapper button:not([disabled])');
      if (loadMoreButton) {
        log.info('Nhấn nút "Xem thêm" để tải thêm dữ liệu...');
        await loadMoreButton.click();

        try {
          await page.waitForFunction(
            (prevCount) => document.querySelectorAll('a.s-item').length > prevCount,
            previousTourCount,
            { timeout: 15000 }
          );
          log.info(`Dữ liệu mới đã được tải. Tổng tour hiện tại: ${await page.evaluate(() => document.querySelectorAll('a.s-item').length)}`);
        } catch (err) {
          log.info('Không còn dữ liệu mới hoặc hết thời gian chờ.');
          hasMoreData = false;
        }
      } else {
        log.info('Không tìm thấy nút "Xem thêm" hoặc nút bị vô hiệu hóa. Kết thúc crawl trang này.');
        hasMoreData = false;
      }
    }
  },
});

await crawler.run(startUrls);

// Ghi file
fs.writeFileSync(outputFile, JSON.stringify(allTours, null, 2), 'utf-8');
console.log(`Đã lưu ${allTours.length} tour vào ${outputFile}`);

// Thêm dấu thời gian cho file sau khi tạo
const now = new Date();
const timestamp = now
  .toISOString()
  .replace(/[-:]/g, '')
  .replace(/\..+/, '')
  .replace('T', '_');
const outputFileWithTimestamp = `${storageDir}/ivivu_tours_${timestamp}.json`;
fs.copyFileSync(outputFile, outputFileWithTimestamp);
console.log(`Đã tạo bản sao với dấu thời gian: ${outputFileWithTimestamp}`);