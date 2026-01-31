# Fumo Sale Tracker

## Project Overview

Fumo Sale Tracker is a full-stack web application designed to track sales and availability of items across various online shops. It features a scraper system to fetch data from supported websites and provides a web interface to view products, manage alerts, and track prices.

![Application screenshot](media/screenshot1.png)

## Technology Stack

*   **Backend**: Node.js, Express, SQLite, Playwright / Selenium (for scraping)
*   **Frontend**: React, TypeScript, Vite, TailwindCSS

## Prerequisites

*   [Node.js](https://nodejs.org/) (Latest LTS recommended)
*   A web browser (Google Chrome or Firefox)
*   **GeckoDriver**: Required for the `FumoxFumoScraper` which uses Selenium and Firefox.
    *   Currently, the path to `geckodriver.exe` is hardcoded in `backend/src/index.ts`. You may need to update this path to match your local installation.

## Getting Started

Follow these steps to get the project running locally.

### 1. Backend Setup

1.  Open a terminal and navigate to the `backend` directory:
    ```bash
    cd backend
    ```
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Start the development server:
    ```bash
    npm run dev
    ```
    The backend server will start at `http://localhost:3001`.

### 2. Frontend Setup

1.  Open a new terminal window and navigate to the `frontend` directory:
    ```bash
    cd frontend
    ```
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Start the development server:
    ```bash
    npm run dev
    ```
    The frontend application will be accessible at the URL shown in the terminal (usually `http://localhost:5173`).

## Building for Production

To build the project for production:

**Backend:**
```bash
cd backend
npm run build
npm start
```

**Frontend:**
```bash
cd frontend
npm run build
npm run preview
```

## Disclaimer

This application was built for educational purposes, any and all rights to the content displayed on the scraped websites belong to their rightful owners. 

If someone wishes to use this project I kindly ask to keep scrapping intervals infrequent in order to not heighten the load on respective shops servers.

If any of the rightful copyright holders wishes for a scrapper contained in this project to be removed, please contact me. I will make appropriate adjustments to the repository.