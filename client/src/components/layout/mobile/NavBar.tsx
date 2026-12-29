import { Box, Button, Grid, alpha } from "@mui/material";
import { useLocation, useNavigate } from "react-router-dom";

import { FontIcon } from "@/components";
import { SEARCH_PAGE_INPUT_ID } from "@/features/search/components/MobileSearchPage";
import { colors } from "@/styles";
import { useEffect, useState } from "react";

export const NavBar = ({ hidden }: { hidden: boolean }): JSX.Element => {
  const location = useLocation();
  const navigate = useNavigate();

  const [routes, setRoutes] = useState([
    {
      category: "home",
      icon: "zi-home",
      activeIcon: "zi-home-solid",
      to: "/",
      original: "/",
    },
    {
      category: "charts",
      icon: "fi-rr-chart-simple",
      activeIcon: "fi-sr-chart-simple",
      to: "/charts",
      original: "/charts",
    },
    {
      category: "saved",
      icon: "zi-saved",
      activeIcon: "zi-saved-solid",
      to: "/saved",
      original: "/saved",
    },
    {
      category: "search",
      icon: "fi-rr-search",
      activeIcon: "fi-rr-search",
      to: "/search",
      original: "/search",
    },
  ]);
  // the tab whose section a path belongs to ("/" only matches home exactly)
  const categoryOf = (pathname: string) =>
    routes.find(
      (route) =>
        route.original != "/" &&
        (pathname == route.original ||
          pathname.startsWith(`${route.original}/`))
    )?.category;

  // start on the tab of the page the app opened on, not always home: otherwise
  // the first tab switch remembers e.g. a search page as home's last page
  const [activeRoute, setActiveRoute] = useState(
    () => categoryOf(location.pathname) || "home"
  );

  // follow links that land on another tab's page (e.g. "/" or "/search/...")
  useEffect(() => {
    const category =
      location.pathname == "/" ? "home" : categoryOf(location.pathname);
    if (category) setActiveRoute(category);
  }, [location.pathname]);

  return (
    <Grid
      container
      sx={[
        {
          py: 0.75,
          // icons only, spread evenly across the middle four fifths of the bar
          width: "80%",
          maxWidth: 360,
          mx: "auto",
          position: "relative",
          maxHeight: hidden ? "0px" : "200px",
          opacity: hidden ? 0 : 1,
          transition: ".3s",
        },
      ]}
    >
      {/* the selected tab's pill: one for the bar, sliding (transform only) to
          whichever tab is chosen */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 0,
          width: "25%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "none",
          transform: `translateX(${Math.max(
            routes.findIndex((route) => route.category == activeRoute),
            0
          ) * 100}%)`,
          transition: "transform .35s cubic-bezier(.32,.72,0,1)",
        }}
      >
        <Box
          sx={{
            // a capsule wider than it is tall, around the icon
            width: 68,
            height: 44,
            borderRadius: 999,
            bgcolor: alpha("#fff", 0.1),
            // frosted, like the mini player above it
            backdropFilter: "blur(20px) saturate(1.4)",
            WebkitBackdropFilter: "blur(20px) saturate(1.4)",
          }}
        />
      </Box>
      {routes.map((route) => {
        const active = activeRoute == route.category;
        return (
          <Grid item xs={3} key={route.category}>
            <Button
              sx={{
                width: "100%",

                textTransform: "none",

                height: 44,
                minWidth: 0,

                opacity: active ? 1 : 0.5,
                // color: active ? "primary.main" : "inherit",

                ...(active && {
                  background: `linear-gradient(45deg, ${colors.primary} 40%, #35ade0)`,
                  backgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }),

                "&:hover": {
                  bgcolor: "inherit",
                },
              }}
              onClick={() => {
                if (active) {
                  // tapping search again on the search page opens its search bar;
                  // focus now, inside the tap, or iOS will not raise the keyboard
                  if (route.category == "search")
                    document
                      .getElementById(SEARCH_PAGE_INPUT_ID)
                      ?.focus();
                  navigate(route.original);
                  setRoutes((prev) => {
                    const i = prev.findIndex(
                      (prevRoute) => activeRoute == prevRoute.category
                    );
                    prev[i] = {
                      ...prev[i],
                      to: route.original,
                    };
                    return prev;
                  });
                } else {
                  setRoutes((prev) => {
                    const i = prev.findIndex(
                      (prevRoute) => activeRoute == prevRoute.category
                    );
                    prev[i] = {
                      ...prev[i],
                      to: location.pathname,
                    };
                    return prev;
                  });
                  navigate(route.to);
                  setActiveRoute(route.category);
                }
              }}
              disableRipple
              aria-label={route.category}
            >
              <FontIcon
                icon={active ? route.activeIcon : route.icon}
                size={22}
              />
            </Button>
          </Grid>
        );
      })}
    </Grid>
  );
};
