/**
 * Types for listing management
 */

export interface PriceChange {
	listingId: number;
	productName: string;
	shopName: string;
	oldPrice: number | null;
	newPrice: number | null;
	currency: string;
	changedAt: Date;
}

export interface StockChange {
	listingId: number;
	productName: string;
	shopName: string;
	wasInStock: boolean;
	nowInStock: boolean;
	changedAt: Date;
}

export interface ItemDetail {
	listingId: number;
	productName: string;
	shopName: string;
	price: number | null;
	currency: string;
	url: string;
	inStock: boolean;
}

export interface ChangeReport {
	shopId: number;
	shopName: string;
	scrapedAt: Date;
	priceChanges: PriceChange[];
	stockChanges: StockChange[];
	newItems: ItemDetail[]; // Changed from simple count to list
	updatedListings: number;
}

export interface PriceHistoryEntry {
	id: number;
	listingId: number;
	price: number;
	inStock: boolean;
	recordedAt: Date;
}

export interface ProcessingResult {
	createdItems: ItemDetail[]; // Changed from number
	updated: number;
	priceChanges: PriceChange[];
	stockChanges: StockChange[];
}
