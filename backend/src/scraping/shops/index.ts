// Export all shop scrapers here
// Add new scrapers as they are created

export { ExampleShopScraper } from './example';
export { GoodSmileScraper } from './goodsmile';
export { FumoxFumoScraper } from './fumoxfumo';
export { AmiAmiScraper } from './amiami';
export { MecchaJapanScraper } from './mecchajapan';

// Example of registering scrapers:
// import { getScrapingManager } from '../manager';
// import { ExampleShopScraper } from './example';
// import { GoodSmileScraper } from './goodsmile';
//
// const manager = getScrapingManager();
// manager.register(new ExampleShopScraper(1));
// manager.register(new GoodSmileScraper(2));
